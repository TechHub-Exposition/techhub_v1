-- Reactions (DR-9, FR-RX), comments (DR-10, FR-CMT) and reports (DR-11, FR-VER-7, FR-CMT-7..10).
-- Rate limits and ownership are forced by triggers, because users can write via REST directly.

-- ------------------------------------------------------------------------------------------------
-- Reactions: private per user; public counts through event_reaction_counts().
-- ------------------------------------------------------------------------------------------------
create table public.reactions (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null check (kind in ('interested', 'going')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
alter table public.reactions enable row level security;
create index reactions_event_idx on public.reactions (event_id, kind);

create function private.reactions_before()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.user_id := auth.uid();
    end if;
    new.created_at := now();
  else
    new.user_id := old.user_id;
    new.event_id := old.event_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  -- FR-RX-5: approved events that haven't ended.
  if not exists (select 1 from public.events
                 where id = new.event_id and status = 'approved' and ends_at > now()) then
    raise exception 'event_not_open' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger reactions_before before insert or update on public.reactions
  for each row execute function private.reactions_before();

create policy reactions_read_own on public.reactions for select to authenticated
  using (user_id = (select auth.uid()));
create policy reactions_insert_own on public.reactions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy reactions_update_own on public.reactions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy reactions_delete_own on public.reactions for delete to authenticated
  using (user_id = (select auth.uid()));

-- ------------------------------------------------------------------------------------------------
-- Comments: two levels, plain text. body is not readable through the table; list_comments()
-- returns it with hidden and deleted bodies blanked.
-- ------------------------------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  parent_id uuid references public.comments (id) on delete cascade,
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  body text,
  hidden boolean not null default false,
  hidden_by uuid references public.profiles (id) on delete set null,
  hidden_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  check ((deleted_at is not null and body is null) or (deleted_at is null and char_length(body) between 1 and 2000))
);
alter table public.comments enable row level security;
create index comments_event_idx on public.comments (event_id, created_at);
create index comments_author_idx on public.comments (author_id, created_at desc);
create index comments_parent_idx on public.comments (parent_id);

create function private.comments_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
  v_parent public.comments;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  new.author_id := v_uid;            -- never trust a client-supplied author
  new.hidden := false;
  new.hidden_by := null;
  new.hidden_at := null;
  new.deleted_at := null;
  new.created_at := now();
  new.body := btrim(new.body);

  perform pg_advisory_xact_lock(hashtextextended('comments:' || v_uid::text, 0));
  if (select count(*) from public.comments
      where author_id = v_uid and created_at > now() - interval '30 seconds') >= 3
  or (select count(*) from public.comments
      where author_id = v_uid and created_at > now() - interval '1 day') >= 50 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  select * into v_event from public.events where id = new.event_id;
  -- FR-CMT-1, FR-CMT-11: approved events, not cancelled, until 30 days after the end.
  if v_event.id is null or v_event.status <> 'approved' or v_event.cancelled_at is not null
     or v_event.ends_at < now() - interval '30 days' then
    raise exception 'comments_closed' using errcode = 'P0001';
  end if;

  if new.parent_id is not null then
    select * into v_parent from public.comments where id = new.parent_id;
    if v_parent.id is null or v_parent.event_id <> new.event_id
       or v_parent.parent_id is not null or v_parent.deleted_at is not null then
      raise exception 'invalid_parent' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
create trigger comments_before_insert before insert on public.comments
  for each row execute function private.comments_before_insert();

create function private.comments_after_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.hidden is distinct from old.hidden then
    perform private.audit(case when new.hidden then 'comment.hidden' else 'comment.unhidden' end,
      'comments', new.id::text, jsonb_build_object('hidden', old.hidden),
      jsonb_build_object('hidden', new.hidden, 'event_id', new.event_id));
  end if;
  return null;
end;
$$;
create trigger comments_after_update after update on public.comments
  for each row execute function private.comments_after_update();

create policy comments_read on public.comments for select to anon, authenticated
  using ((deleted_at is null and exists (select 1 from public.events e where e.id = event_id))
         or author_id = (select auth.uid())
         or private.is_admin());
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()));

-- ------------------------------------------------------------------------------------------------
-- Reports: never auto-hide or auto-unpublish (FR-CMT-8, FR-VER-7).
-- ------------------------------------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  target_type text not null check (target_type in ('event', 'comment')),
  target_id uuid not null,
  reason text not null check (reason in ('scam', 'wrong_info', 'spam', 'duplicate', 'harassment', 'misinformation', 'other')),
  note text check (char_length(note) <= 500),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  priority text not null default 'normal' check (priority in ('normal', 'high')),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id),
  check (reason <> 'other' or coalesce(char_length(btrim(note)), 0) > 0),
  check ((target_type = 'event' and reason in ('scam', 'wrong_info', 'spam', 'duplicate', 'other'))
      or (target_type = 'comment' and reason in ('spam', 'harassment', 'misinformation', 'other')))
);
alter table public.reports enable row level security;
create index reports_open_idx on public.reports (target_type, target_id) where status = 'open';
create index reports_reporter_idx on public.reports (reporter_id, target_type, created_at desc);

create function private.reports_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_event public.events;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  new.reporter_id := v_uid;
  new.status := 'open';
  new.priority := 'normal';
  new.resolved_by := null;
  new.resolved_at := null;
  new.created_at := now();

  if new.target_type = 'event' then
    select * into v_event from public.events where id = new.target_id and status = 'approved';
    if v_event.id is null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if v_event.auto_approved or private.event_is_trusted(v_event.submitted_by, v_event.host_page_id) then
      new.priority := 'high';
    end if;
  elsif not exists (select 1 from public.comments where id = new.target_id and deleted_at is null) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('reports:' || v_uid::text, 0));
  if (select count(*) from public.reports
      where reporter_id = v_uid and target_type = new.target_type
        and created_at > now() - interval '1 day')
     >= (case when new.target_type = 'event' then 10 else 20 end) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger reports_before_insert before insert on public.reports
  for each row execute function private.reports_before_insert();

create policy reports_read on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or private.is_admin());
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid()));

-- ------------------------------------------------------------------------------------------------
-- Grants
-- ------------------------------------------------------------------------------------------------
revoke all on public.reactions, public.comments, public.reports from anon, authenticated;
grant select, delete on public.reactions to authenticated;
grant insert (event_id, kind), update (kind) on public.reactions to authenticated;
grant select (id, event_id, parent_id, author_id, hidden, deleted_at, created_at) on public.comments to anon, authenticated;
grant insert (event_id, parent_id, body) on public.comments to authenticated;
grant select on public.reports to authenticated;
grant insert (target_type, target_id, reason, note) on public.reports to authenticated;

-- ------------------------------------------------------------------------------------------------
-- RPCs
-- ------------------------------------------------------------------------------------------------
create function public.event_reaction_counts(p_event_ids uuid[])
returns table (event_id uuid, interested bigint, going bigint)
language sql stable security definer set search_path = ''
as $$
  select e.id,
         count(*) filter (where r.kind = 'interested'),
         count(*) filter (where r.kind = 'going')
  from public.events e
  left join public.reactions r on r.event_id = e.id
  where e.id = any (p_event_ids[1:100]) and e.status = 'approved'
  group by e.id;
$$;

-- Comments of an event the caller can see, oldest first. Hidden bodies are blanked for everyone
-- but admins; deleted comments appear only as placeholders for their replies (FR-CMT-6, -9).
-- Badges come from data users can't write (FR-CMT-3).
create function public.list_comments(p_event_id uuid)
returns table (
  id uuid, parent_id uuid, author_id uuid, author_handle text, author_display_name text,
  author_avatar_url text, body text, hidden boolean, deleted boolean, created_at timestamptz,
  is_organiser boolean, is_admin boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_event public.events;
  v_page_owner uuid;
  v_admin boolean := private.is_admin();
begin
  select * into v_event from public.events where public.events.id = p_event_id;
  if v_event.id is null or not (v_event.status = 'approved' or private.can_edit_event(v_event.id)) then
    return;
  end if;
  select owner_id into v_page_owner from public.pages where public.pages.id = v_event.host_page_id;
  return query
  select c.id, c.parent_id,
         case when c.deleted_at is null then c.author_id end,
         case when c.deleted_at is null then p.handle end,
         case when c.deleted_at is null then p.display_name end,
         case when c.deleted_at is null then p.avatar_url end,
         case when c.deleted_at is not null then null when c.hidden and not v_admin then null else c.body end,
         c.hidden, c.deleted_at is not null, c.created_at,
         c.deleted_at is null and coalesce(c.author_id = v_event.submitted_by or c.author_id = v_page_owner, false),
         c.deleted_at is null and exists (select 1 from public.user_roles ur
                                          where ur.user_id = c.author_id and ur.role = 'admin')
  from public.comments c
  left join public.profiles p on p.id = c.author_id
  where c.event_id = p_event_id
    and (c.deleted_at is null
         or exists (select 1 from public.comments r where r.parent_id = c.id and r.deleted_at is null))
  order by c.created_at, c.id
  limit 1000;
end;
$$;

create function public.delete_comment(p_comment_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.comments set deleted_at = now(), body = null
  where id = p_comment_id and author_id = auth.uid() and deleted_at is null;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- FR-CMT-9: the event owner (incl. the host page's owner) or an admin.
create function public.hide_comment(p_comment_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  select event_id into v_event_id from public.comments where id = p_comment_id;
  if v_event_id is null or not private.can_edit_event(v_event_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.comments set hidden = true, hidden_by = auth.uid(), hidden_at = now()
  where id = p_comment_id and not hidden;
end;
$$;

create function public.unhide_comment(p_comment_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  select event_id into v_event_id from public.comments where id = p_comment_id;
  if v_event_id is null or not private.can_edit_event(v_event_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.comments set hidden = false, hidden_by = null, hidden_at = null
  where id = p_comment_id and hidden;
end;
$$;

-- FR-CMT-10 (and event reports): close every open report on a target.
-- Comment actions: 'hide' (hides and marks actioned) or 'dismiss'. Event actions: 'actioned'
-- (after unpublishing or editing it) or 'dismiss'.
create function public.resolve_report(p_target_type text, p_target_id uuid, p_action text)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_status text;
  v_count integer;
begin
  if p_action = 'dismiss' then
    v_status := 'dismissed';
  elsif (p_target_type = 'comment' and p_action = 'hide') or (p_target_type = 'event' and p_action = 'actioned') then
    v_status := 'actioned';
  else
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  if p_target_type = 'comment' and p_action = 'hide' then
    perform public.hide_comment(p_target_id);
  end if;
  update public.reports set status = v_status, resolved_by = v_admin, resolved_at = now()
  where target_type = p_target_type and target_id = p_target_id and status = 'open';
  get diagnostics v_count = row_count;
  perform private.audit('reports.' || v_status, 'reports', p_target_id::text, null,
    jsonb_build_object('target_type', p_target_type, 'count', v_count));
  return v_count;
end;
$$;

revoke execute on all functions in schema private, public from public;
grant execute on function public.event_reaction_counts(uuid[]) to anon, authenticated;
grant execute on function public.list_comments(uuid) to anon, authenticated;
grant execute on function
  public.delete_comment(uuid),
  public.hide_comment(uuid),
  public.unhide_comment(uuid),
  public.resolve_report(text, uuid, text)
to authenticated;
