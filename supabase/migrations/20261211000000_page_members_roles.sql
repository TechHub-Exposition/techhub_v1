-- FR-PAGE-7 (#46): Replace pages.owner_id with page_members (owner, admin),
-- add owner-checked add/remove member RPCs with audit_log writes, and update
-- page/event/transfer/deletion helpers to use page_members.

-- 1. Backfill existing page owners into page_members.
insert into public.page_members (page_id, user_id, role, added_by)
select id, owner_id, 'owner', owner_id
from public.pages
on conflict (page_id, user_id) do update set role = 'owner';

-- 2. Update ownership helper to read page_members.
create or replace function private.is_page_owner(p_page_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.page_members
    where page_id = p_page_id and user_id = (select auth.uid()) and role = 'owner'
  );
$$;

-- 3. Update pages RLS policies so they don't depend on pages.owner_id.
drop policy if exists pages_read on public.pages;
create policy pages_read on public.pages for select to anon, authenticated
  using (status = 'approved' or private.is_page_member(id) or private.is_admin());

drop policy if exists pages_insert on public.pages;
create policy pages_insert on public.pages for insert to authenticated
  with check (created_by = (select auth.uid()) or created_by is null);

drop policy if exists pages_update on public.pages;
create policy pages_update on public.pages for update to authenticated
  using (private.is_page_owner(id) or private.is_admin())
  with check (private.is_page_owner(id) or private.is_admin());

-- 4. Update pages triggers to stop referencing owner_id and seed page_members on insert.
create or replace function private.pages_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  new.created_at := now();
  new.updated_at := now();
  if v_uid is null then
    return new;
  end if;
  new.created_by := v_uid;
  new.verified := false;
  new.reconfirm_verification := false;
  if private.is_admin() then
    new.status := 'approved';
    new.approved_by := v_uid;
    new.approved_at := now();
    return new;
  end if;
  new.status := 'pending';
  new.institution_id := null;
  new.approved_by := null;
  new.approved_at := null;
  if private.is_reserved_handle(new.handle) then
    raise exception 'reserved_handle' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pages:' || v_uid::text, 0));
  if (select count(*) from public.pages
      where created_by = v_uid and created_at > now() - interval '7 days') >= 2 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function private.pages_after_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.created_by is not null then
    insert into public.page_members (page_id, user_id, role, added_by)
    values (new.id, new.created_by, 'owner', new.created_by)
    on conflict (page_id, user_id) do update set role = 'owner';
  end if;
  perform private.audit('page.created', 'pages', new.id::text, null,
    jsonb_build_object('handle', new.handle, 'name', new.name, 'status', new.status));
  return null;
end;
$$;

create or replace function private.pages_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  new.id := old.id;
  new.created_at := old.created_at;
  if new.created_by is not null
     or exists (select 1 from public.profiles where id = old.created_by) then
    new.created_by := old.created_by;
  end if;
  if v_uid is not null and not private.is_admin() then
    if new.handle is distinct from old.handle and private.is_reserved_handle(new.handle) then
      raise exception 'reserved_handle' using errcode = '22023';
    end if;
    if old.status = 'approved' and new.status = 'approved' and (
         new.name is distinct from old.name
      or new.handle is distinct from old.handle
      or new.logo_path is distinct from old.logo_path
      or new.type is distinct from old.type
      or new.links is distinct from old.links
      or new.contact_email is distinct from old.contact_email) then
      new.status := 'pending';
      insert into public.page_review (page_id, previous_snapshot) values (old.id, to_jsonb(old))
      on conflict (page_id) do update set previous_snapshot = excluded.previous_snapshot, updated_at = now();
    elsif old.status = 'rejected' and new.status = 'rejected' then
      new.status := 'pending';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.pages_after_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_diff jsonb := private.diff(to_jsonb(old), to_jsonb(new), array['updated_at']);
  v_old_path text := '/p/' || old.handle;
  v_new_path text := '/p/' || new.handle;
  v_action text;
begin
  if v_diff -> 'after' = '{}'::jsonb then
    return null;
  end if;
  if new.handle is distinct from old.handle and old.approved_at is not null then
    delete from public.slug_redirects where old_path = v_new_path;
    update public.slug_redirects set new_path = v_new_path where new_path = v_old_path;
    insert into public.slug_redirects (old_path, new_path) values (v_old_path, v_new_path)
    on conflict (old_path) do update set new_path = excluded.new_path;
  end if;
  v_action := case
    when new.status is distinct from old.status then
      case
        when new.status = 'approved' then 'page.approved'
        when new.status = 'rejected' then 'page.rejected'
        when old.status = 'rejected' then 'page.resubmitted'
        when private.is_admin() then 'page.unpublished'
        else 'page.rereview'
      end
    when new.verified is distinct from old.verified then
      case when new.verified then 'page.verified' else 'page.unverified' end
    when new.institution_id is distinct from old.institution_id then 'page.institution_linked'
    when auth.uid() is not null and not private.is_admin() and old.status = 'approved' then 'page.edited_unreviewed'
    else 'page.edited'
  end;
  perform private.audit(v_action, 'pages', new.id::text, v_diff -> 'before', v_diff -> 'after');
  return null;
end;
$$;

-- 5. Update event helpers & triggers so page members (owner + admin) can post/edit/moderate.
create or replace function private.is_event_owner(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    where e.id = p_event_id
      and (e.submitted_by = (select auth.uid())
           or (e.host_page_id is not null and private.is_page_member(e.host_page_id)))
  );
$$;

create or replace function private.event_is_trusted(p_submitted_by uuid, p_host_page_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_host_page_id is null then
      exists (select 1 from public.profiles where id = p_submitted_by and verified)
    else
      exists (
        select 1 from public.pages p
        join public.page_members m on m.page_id = p.id
        where p.id = p_host_page_id and p.verified and p.status = 'approved' and m.user_id = p_submitted_by
      )
  end;
$$;

-- Update events_before_insert and events_before_update to check page_members instead of pages.owner_id.
create or replace function private.events_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := private.is_admin();
  v_page public.pages;
  v_trusted boolean;
begin
  new.created_at := now();
  new.updated_at := now();

  if new.host_page_id is not null then
    select * into v_page from public.pages where id = new.host_page_id;
    if v_uid is not null and not v_admin
       and (v_page.status is distinct from 'approved'
            or not exists (select 1 from public.page_members
                           where page_id = new.host_page_id and user_id = v_uid)) then
      raise exception 'forbidden' using errcode = '42501', detail = 'host page not owned';
    end if;
    -- FR-PAGE-3: a page linked to an institution makes its events default to that institution.
    if new.host_institution_id is null then
      new.host_institution_id := v_page.institution_id;
    end if;
  end if;

  if v_uid is null then
    -- Migrations, seed and the CI import: values are trusted, but slugs are still generated.
    if new.slug is null then
      new.slug := private.event_slug(new.title, new.starts_at, new.id);
    end if;
    return new;
  end if;

  new.slug := private.event_slug(new.title, new.starts_at, new.id);
  new.submitted_by := v_uid;
  new.created_by := v_uid;
  new.status := 'pending';
  new.auto_approved := false;
  new.approved_by := null;
  new.approved_at := null;
  new.cancelled_at := null;
  new.removed_at := null;
  new.previous_starts_at := null;

  if v_admin then
    -- FR-ADM-4: admin-created events are approved.
    new.status := 'approved';
    new.approved_by := v_uid;
    new.approved_at := now();
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('events:' || v_uid::text, 0));
  if (select count(*) from public.events
      where created_by = v_uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  -- FR-VER-2: verified account ("Just me") or verified page owned by the submitter, at most
  -- 5 auto-published events per day per account and per page.
  v_trusted := private.event_is_trusted(v_uid, new.host_page_id)
    and (select count(*) from public.events
         where created_by = v_uid and auto_approved and created_at > now() - interval '1 day') < 5
    and (new.host_page_id is null
         or (select count(*) from public.events
             where host_page_id = new.host_page_id and auto_approved
               and created_at > now() - interval '1 day') < 5);
  if v_trusted then
    new.status := 'approved';
    new.auto_approved := true;
    new.approved_at := now();
  end if;
  return new;
end;
$$;

create or replace function private.events_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := private.is_admin();
  v_link_change boolean;
  v_sensitive boolean;
  v_content_change boolean;
begin
  new.id := old.id;
  if new.created_by is not null
     or exists (select 1 from public.profiles where id = old.created_by) then
    new.created_by := old.created_by;
  end if;
  new.created_at := old.created_at;

  if v_uid is not null and not v_admin
     and new.host_page_id is distinct from old.host_page_id and new.host_page_id is not null
     and not exists (
       select 1 from public.pages p
       join public.page_members m on m.page_id = p.id
       where p.id = new.host_page_id and m.user_id = v_uid and p.status = 'approved'
     ) then
    raise exception 'forbidden' using errcode = '42501', detail = 'host page not owned';
  end if;

  if old.approved_at is not null then
    new.slug := old.slug;
  elsif new.title is distinct from old.title or new.starts_at is distinct from old.starts_at then
    new.slug := private.event_slug(new.title, new.starts_at, new.id);
  end if;

  if old.status = 'approved' and new.starts_at is distinct from old.starts_at then
    new.previous_starts_at := old.starts_at;
  end if;

  if new.mode is distinct from old.mode then
    if old.status = 'approved' and new.mode = 'online' and old.mode in ('in_person', 'hybrid') then
      new.previous_mode := old.mode;
    elsif new.mode in ('in_person', 'hybrid') then
      new.previous_mode := null;
    end if;
  end if;

  v_link_change :=
       new.registration_url is distinct from old.registration_url
    or new.registration_mode is distinct from old.registration_mode
    or new.online_url is distinct from old.online_url
    or new.photo_album_url is distinct from old.photo_album_url
    or new.host_page_id is distinct from old.host_page_id
    or private.url_set(new.description_md) is distinct from private.url_set(old.description_md)
    or private.url_set(new.details::text) is distinct from private.url_set(old.details::text);
  v_sensitive := v_link_change
    or new.title is distinct from old.title
    or new.type is distinct from old.type
    or new.subtype is distinct from old.subtype
    or new.starts_at is distinct from old.starts_at
    or new.ends_at is distinct from old.ends_at
    or new.mode is distinct from old.mode
    or new.venue_name is distinct from old.venue_name
    or new.address is distinct from old.address
    or new.city is distinct from old.city
    or new.host_institution_id is distinct from old.host_institution_id
    or new.cover_path is distinct from old.cover_path
    or new.price_lkr is distinct from old.price_lkr;
  v_content_change := v_sensitive
    or new.summary is distinct from old.summary
    or new.description_md is distinct from old.description_md
    or new.tags is distinct from old.tags
    or new.topics is distinct from old.topics
    or new.capacity is distinct from old.capacity
    or new.details is distinct from old.details
    or new.host_page_suggestion is distinct from old.host_page_suggestion;

  if v_uid is not null and not v_admin and v_content_change then
    if old.status = 'rejected' and new.status = 'rejected' then
      new.status := 'pending';
    elsif old.status = 'approved' and new.status = 'approved'
      and ((private.event_is_trusted(old.submitted_by, old.host_page_id) and v_link_change)
           or (not private.event_is_trusted(old.submitted_by, old.host_page_id) and v_sensitive)) then
      new.status := 'pending';
      new.auto_approved := false;
      insert into public.event_review (event_id, previous_snapshot)
      values (old.id, to_jsonb(old) - 'search')
      on conflict (event_id) do update set previous_snapshot = excluded.previous_snapshot, updated_at = now();
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- 6. Update ownership transfer helpers/RPCs to use page_members.
create or replace function private.apply_transfer(p_target_type text, p_target_id uuid, p_from uuid, p_to uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_verified boolean;
begin
  if p_target_type = 'event' then
    update public.events set submitted_by = p_to where id = p_target_id;
  else
    insert into public.page_members (page_id, user_id, role, added_by)
    values (p_target_id, p_to, 'owner', coalesce(auth.uid(), p_to))
    on conflict (page_id, user_id) do update set role = 'owner';

    if p_from is not null and p_from <> p_to then
      delete from public.page_members where page_id = p_target_id and user_id = p_from;
      update public.events set submitted_by = p_to where host_page_id = p_target_id and submitted_by = p_from;
    end if;

    select verified into v_verified from public.pages where id = p_target_id;
    if v_verified then
      update public.pages set verified = false, reconfirm_verification = true where id = p_target_id;
    end if;
    perform private.audit('page.owner_changed', 'pages', p_target_id::text,
      jsonb_build_object('from', p_from), jsonb_build_object('to', p_to));
  end if;
end;
$$;

create or replace function private.current_owner(p_target_type text, p_target_id uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select case p_target_type
    when 'event' then (select submitted_by from public.events where id = p_target_id)
    when 'page' then (
      select user_id from public.page_members
      where page_id = p_target_id and role = 'owner'
      order by created_at asc
      limit 1
    )
  end;
$$;

create or replace function public.start_transfer(p_target_type text, p_target_id uuid, p_to_handle text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_to uuid;
  v_from uuid;
  v_label text;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_target_type = 'event' then
    select submitted_by, title into v_from, v_label from public.events where id = p_target_id for update;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if not private.is_event_owner(p_target_id) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  elsif p_target_type = 'page' then
    select name into v_label from public.pages where id = p_target_id for update;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if not private.is_page_owner(p_target_id) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    v_from := v_uid;
  else
    raise exception 'invalid_target_type' using errcode = '22023';
  end if;

  select id into v_to from public.profiles
  where handle = lower(btrim(ltrim(btrim(p_to_handle), '@'))) and deleted_at is null;
  if v_to is null then
    raise exception 'not_found' using errcode = 'P0002', detail = 'recipient';
  end if;
  if v_to = v_from or v_to = v_uid then
    raise exception 'invalid_recipient' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('transfers:' || v_uid::text, 0));
  if (select count(*) from public.ownership_transfers
      where started_by = v_uid and not assisted and created_at > now() - interval '1 day') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  update public.ownership_transfers set status = 'expired', resolved_at = now()
  where target_type = p_target_type and target_id = p_target_id and status = 'open' and expires_at <= now();

  if exists (select 1 from public.ownership_transfers
             where target_type = p_target_type and target_id = p_target_id and status = 'open') then
    raise exception 'transfer_already_open' using errcode = '23505';
  end if;

  insert into public.ownership_transfers (target_type, target_id, target_label, from_user, to_user, started_by)
  values (p_target_type, p_target_id, left(v_label, 200), v_from, v_to, v_uid)
  returning id into v_id;

  perform private.audit('transfer.started', 'ownership_transfers', v_id::text, null,
    jsonb_build_object('target_type', p_target_type, 'target_id', p_target_id, 'from', v_from, 'to', v_to));
  return v_id;
end;
$$;

create or replace function public.admin_transfer(p_target_type text, p_target_id uuid, p_to_user uuid, p_reason text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_reason text := private.require_reason(p_reason);
  v_from uuid;
  v_label text;
  v_id uuid;
begin
  if p_target_type = 'event' then
    select submitted_by, title into v_from, v_label from public.events where id = p_target_id for update;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  elsif p_target_type = 'page' then
    select name into v_label from public.pages where id = p_target_id for update;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    select user_id into v_from from public.page_members
    where page_id = p_target_id and role = 'owner'
    order by created_at asc
    limit 1;
  else
    raise exception 'invalid_target_type' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_to_user and deleted_at is null) then
    raise exception 'not_found' using errcode = 'P0002', detail = 'recipient';
  end if;
  update public.ownership_transfers set status = 'cancelled', resolved_at = now()
  where target_type = p_target_type and target_id = p_target_id and status = 'open';
  insert into public.ownership_transfers (target_type, target_id, target_label, from_user, to_user,
    started_by, status, assisted, reason, resolved_at)
  values (p_target_type, p_target_id, left(v_label, 200), v_from, p_to_user, v_admin, 'accepted', true,
    v_reason, now())
  returning id into v_id;
  perform private.set_audit_reason(v_reason);
  perform private.apply_transfer(p_target_type, p_target_id, v_from, p_to_user);
  perform private.audit('transfer.assisted', 'ownership_transfers', v_id::text, null,
    jsonb_build_object('target_type', p_target_type, 'target_id', p_target_id, 'from', v_from, 'to', p_to_user));
  perform private.set_audit_reason(null);
  return v_id;
end;
$$;

-- 7. Update my_pages, admin_list_pages, delete_my_account, list_comments, and drop pages.owner_id.
create or replace function public.my_pages()
returns setof public.pages
language sql stable security definer set search_path = ''
as $$
  select p.*
  from public.pages p
  join public.page_members m on m.page_id = p.id
  where m.user_id = (select auth.uid())
  order by p.name;
$$;

create or replace function public.admin_list_pages(p_status text default null)
returns table (page public.pages, owner_handle text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select p,
    (
      select pr.handle
      from public.page_members m
      join public.profiles pr on pr.id = m.user_id
      where m.page_id = p.id and m.role = 'owner'
      order by m.created_at asc
      limit 1
    )
  from public.pages p
  where p_status is null or p.status = p_status or (p_status = 'reconfirm' and p.reconfirm_verification)
  order by p.created_at;
end;
$$;

create or replace function public.delete_my_account()
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.page_members pm
    where pm.user_id = v_uid and pm.role = 'owner'
      and not exists (
        select 1 from public.page_members pm2
        where pm2.page_id = pm.page_id and pm2.role = 'owner' and pm2.user_id <> v_uid
      )
  ) then
    raise exception 'owns_page' using errcode = 'P0001',
      detail = 'Transfer ownership of your page(s) before deleting your account.';
  end if;

  perform private.audit('account.deleted', 'profiles', v_uid::text);
  delete from auth.users where id = v_uid;
end;
$$;

drop function if exists public.list_comments(uuid);
create function public.list_comments(p_event_id uuid)
returns table (
  id uuid, parent_id uuid, author_id uuid, author_handle text, author_display_name text,
  author_avatar_url text, author_deleted boolean, body text, hidden boolean, deleted boolean,
  created_at timestamptz, is_organiser boolean, is_admin boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_event public.events;
  v_admin boolean := private.is_admin();
begin
  select * into v_event from public.events where public.events.id = p_event_id;
  if v_event.id is null or not (v_event.status = 'approved' or private.can_edit_event(v_event.id)) then
    return;
  end if;
  return query
  select c.id, c.parent_id,
         case when c.deleted_at is null then c.author_id end,
         case when c.deleted_at is null then p.handle end,
         case when c.deleted_at is null then p.display_name end,
         case when c.deleted_at is null then p.avatar_url end,
         c.deleted_at is null and c.author_id is null,   -- author_id is set null only by account deletion
         case when c.deleted_at is not null then null when c.hidden and not v_admin then null else c.body end,
         c.hidden, c.deleted_at is not null, c.created_at,
         c.deleted_at is null and (
           c.author_id = v_event.submitted_by
           or (v_event.host_page_id is not null and exists (
             select 1 from public.page_members pm
             where pm.page_id = v_event.host_page_id and pm.user_id = c.author_id
           ))
         ),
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

drop index if exists public.pages_owner_idx;
alter table public.pages drop column if exists owner_id;

-- 8. Page membership RPCs (FR-PAGE-7).
create function public.list_page_members(p_page_id uuid)
returns table (
  user_id uuid,
  handle text,
  display_name text,
  role text,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.is_page_member(p_page_id) or private.is_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select m.user_id, pr.handle, pr.display_name, m.role, m.created_at
  from public.page_members m
  join public.profiles pr on pr.id = m.user_id
  where m.page_id = p_page_id
  order by (case when m.role = 'owner' then 0 else 1 end), m.created_at asc;
end;
$$;

create function public.add_page_member(p_page_id uuid, p_handle text, p_role text default 'admin')
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_old_role text;
begin
  if v_uid is null or not (private.is_page_owner(p_page_id) or private.is_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role not in ('owner', 'admin') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  -- FR-PAGE-7: ownership offers use the two-step transfer (start_transfer/respond_transfer), so a
  -- page owner can only add admins. Site admins may still set an owner directly (FR-PAGE-6, -12).
  if p_role = 'owner' and not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501', detail = 'owners are offered through a transfer';
  end if;

  select id into v_target
  from public.profiles
  where handle = lower(btrim(ltrim(btrim(p_handle), '@'))) and deleted_at is null;
  if v_target is null then
    raise exception 'not_found' using errcode = 'P0002', detail = 'member';
  end if;

  perform 1 from public.page_members where page_id = p_page_id for update;
  select role into v_old_role from public.page_members where page_id = p_page_id and user_id = v_target;
  -- A page always has at least one owner: demoting the last owner to admin is refused, the same
  -- rule remove_page_member applies.
  if v_old_role = 'owner' and p_role <> 'owner'
     and (select count(*) from public.page_members where page_id = p_page_id and role = 'owner') <= 1 then
    raise exception 'last_owner' using errcode = 'P0001', detail = 'A page must always have at least one owner.';
  end if;

  insert into public.page_members (page_id, user_id, role, added_by)
  values (p_page_id, v_target, p_role, v_uid)
  on conflict (page_id, user_id) do update set role = excluded.role, added_by = v_uid;

  perform private.audit(
    'page.member_added',
    'page_members',
    p_page_id::text,
    case when v_old_role is not null then jsonb_build_object('user_id', v_target, 'role', v_old_role) else null end,
    jsonb_build_object('user_id', v_target, 'role', p_role)
  );
  return v_target;
end;
$$;

create function public.remove_page_member(p_page_id uuid, p_user_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_owner_count integer;
begin
  if v_uid is null or not (private.is_page_owner(p_page_id) or private.is_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  perform 1 from public.page_members where page_id = p_page_id for update;

  select role into v_role from public.page_members where page_id = p_page_id and user_id = p_user_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if v_role = 'owner' then
    select count(*) into v_owner_count from public.page_members where page_id = p_page_id and role = 'owner';
    if v_owner_count <= 1 then
      raise exception 'last_owner' using errcode = 'P0001',
        detail = 'A page must always have at least one owner.';
    end if;
  end if;

  delete from public.page_members where page_id = p_page_id and user_id = p_user_id;

  perform private.audit(
    'page.member_removed',
    'page_members',
    p_page_id::text,
    jsonb_build_object('user_id', p_user_id, 'role', v_role),
    null
  );
end;
$$;

-- FR-VER-4: verification does not survive a change of hands (owner added/changed/removed).
create function private.page_members_after_owner_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_page_id uuid := coalesce(new.page_id, old.page_id);
  v_owner_changed boolean := false;
begin
  if tg_op = 'INSERT' then
    v_owner_changed := new.role = 'owner'
      and exists (select 1 from public.page_members
                  where page_id = v_page_id and role = 'owner' and user_id <> new.user_id);
  elsif tg_op = 'UPDATE' then
    v_owner_changed := (old.role = 'owner' or new.role = 'owner') and old.role is distinct from new.role;
  elsif tg_op = 'DELETE' then
    v_owner_changed := old.role = 'owner';
  end if;

  if v_owner_changed then
    update public.pages
    set verified = false, reconfirm_verification = true
    where id = v_page_id and verified;
  end if;
  return null;
end;
$$;

create trigger page_members_after_owner_change
  after insert or update or delete on public.page_members
  for each row execute function private.page_members_after_owner_change();

revoke execute on function
  private.page_members_after_owner_change(),
  public.list_page_members(uuid),
  public.add_page_member(uuid, text, text),
  public.remove_page_member(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.list_comments(uuid) to anon, authenticated;
grant execute on function
  public.list_page_members(uuid),
  public.add_page_member(uuid, text, text),
  public.remove_page_member(uuid, uuid)
  to authenticated;
