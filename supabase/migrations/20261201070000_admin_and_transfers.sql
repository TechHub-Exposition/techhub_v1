-- Ownership transfers (DR-24, FR-SUB-11..12, FR-PAGE-4), verification (FR-VER-1, -4, -6) and the
-- admin RPC surface (SRS §7.3). Every RPC is SECURITY DEFINER with search_path = '' and checks the
-- caller itself; EXECUTE goes to authenticated only.

create table public.ownership_transfers (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('event', 'page')),
  target_id uuid not null,
  target_label text check (char_length(target_label) <= 200),   -- title/name when offered
  from_user uuid references public.profiles (id) on delete set null,
  to_user uuid not null references public.profiles (id) on delete cascade,
  started_by uuid references public.profiles (id) on delete set null,
  status text not null default 'open'
    check (status in ('open', 'accepted', 'declined', 'cancelled', 'expired')),
  assisted boolean not null default false,
  reason text check (char_length(reason) <= 1000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  resolved_at timestamptz,
  check (not assisted or reason is not null)
);
alter table public.ownership_transfers enable row level security;
create unique index ownership_transfers_one_open on public.ownership_transfers (target_type, target_id)
  where status = 'open';
create index ownership_transfers_to_idx on public.ownership_transfers (to_user, status);
create index ownership_transfers_from_idx on public.ownership_transfers (from_user, status);
create index ownership_transfers_started_idx on public.ownership_transfers (started_by, created_at desc);

create policy ownership_transfers_read on public.ownership_transfers for select to authenticated
  using ((select auth.uid()) in (from_user, to_user, started_by) or private.is_admin());
revoke all on public.ownership_transfers from anon, authenticated;
grant select on public.ownership_transfers to authenticated;

-- ------------------------------------------------------------------------------------------------
-- Internal helpers
-- ------------------------------------------------------------------------------------------------
create function private.require_admin()
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

create function private.require_reason(p_reason text)
returns text
language plpgsql immutable set search_path = ''
as $$
begin
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  return btrim(p_reason);
end;
$$;

-- Moves ownership. For a page, the events the old owner submitted on it move too, so the old
-- owner loses edit rights over the page's events (FR-PAGE-4).
create function private.apply_transfer(p_target_type text, p_target_id uuid, p_from uuid, p_to uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_target_type = 'event' then
    update public.events set submitted_by = p_to where id = p_target_id;
  else
    update public.pages set owner_id = p_to where id = p_target_id;
    update public.events set submitted_by = p_to where host_page_id = p_target_id and submitted_by = p_from;
  end if;
end;
$$;

create function private.current_owner(p_target_type text, p_target_id uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select case p_target_type
    when 'event' then (select submitted_by from public.events where id = p_target_id)
    when 'page' then (select owner_id from public.pages where id = p_target_id)
  end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Transfers (FR-SUB-11, FR-PAGE-4)
-- ------------------------------------------------------------------------------------------------
create function public.start_transfer(p_target_type text, p_target_id uuid, p_to_handle text)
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
    select owner_id, name into v_from, v_label from public.pages where id = p_target_id for update;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if v_from is distinct from v_uid then
      raise exception 'forbidden' using errcode = '42501';
    end if;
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

create function public.cancel_transfer(p_transfer_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_t public.ownership_transfers;
begin
  select * into v_t from public.ownership_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if auth.uid() is null
     or not (auth.uid() in (v_t.from_user, v_t.started_by) or private.is_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_t.status <> 'open' then
    raise exception 'transfer_not_open' using errcode = 'P0001';
  end if;
  update public.ownership_transfers set status = 'cancelled', resolved_at = now() where id = p_transfer_id;
  perform private.audit('transfer.cancelled', 'ownership_transfers', p_transfer_id::text);
end;
$$;

create function public.respond_transfer(p_transfer_id uuid, p_accept boolean)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_t public.ownership_transfers;
begin
  select * into v_t from public.ownership_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if auth.uid() is null or v_t.to_user is distinct from auth.uid() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_t.status <> 'open' then
    raise exception 'transfer_not_open' using errcode = 'P0001';
  end if;
  if v_t.expires_at <= now() then
    raise exception 'transfer_expired' using errcode = 'P0001';
  end if;
  if not coalesce(p_accept, false) then
    update public.ownership_transfers set status = 'declined', resolved_at = now() where id = p_transfer_id;
    perform private.audit('transfer.declined', 'ownership_transfers', p_transfer_id::text);
    return 'declined';
  end if;
  if private.current_owner(v_t.target_type, v_t.target_id) is distinct from v_t.from_user then
    raise exception 'owner_changed' using errcode = 'P0001';
  end if;
  perform private.set_audit_reason('transfer ' || p_transfer_id::text);
  perform private.apply_transfer(v_t.target_type, v_t.target_id, v_t.from_user, v_t.to_user);
  perform private.set_audit_reason(null);
  update public.ownership_transfers set status = 'accepted', resolved_at = now() where id = p_transfer_id;
  perform private.audit('transfer.accepted', 'ownership_transfers', p_transfer_id::text);
  return 'accepted';
end;
$$;

-- FR-SUB-12: assisted transfer, reason required, shown to the previous owner through the
-- ownership_transfers row they can read.
create function public.admin_transfer(p_target_type text, p_target_id uuid, p_to_user uuid, p_reason text)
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
  elsif p_target_type = 'page' then
    select owner_id, name into v_from, v_label from public.pages where id = p_target_id for update;
  else
    raise exception 'invalid_target_type' using errcode = '22023';
  end if;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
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

-- ------------------------------------------------------------------------------------------------
-- Event moderation (FR-ADM-3, FR-SUB-9, FR-VER-6, FR-ADM-12)
-- ------------------------------------------------------------------------------------------------
create function public.approve_event(p_event_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
begin
  update public.events
  set status = 'approved', approved_by = v_admin, approved_at = now(), auto_approved = false, removed_at = null
  where id = p_event_id and status = 'pending';
  if not found then
    raise exception 'not_pending' using errcode = 'P0001';
  end if;
  update public.event_review set rejection_reason = null, unpublish_reason = null where event_id = p_event_id;
end;
$$;

create function public.reject_event(p_event_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_reason text := private.require_reason(p_reason);
begin
  perform private.set_audit_reason(v_reason);
  update public.events set status = 'rejected' where id = p_event_id and status = 'pending';
  if not found then
    raise exception 'not_pending' using errcode = 'P0001';
  end if;
  perform private.set_audit_reason(null);
  update public.event_review set rejection_reason = v_reason where event_id = p_event_id;
end;
$$;

-- Back to pending with a reason shown to the owner. p_abuse also makes the URL answer 410.
create function public.unpublish_event(p_event_id uuid, p_reason text, p_abuse boolean default false)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_reason text := private.require_reason(p_reason);
begin
  perform private.set_audit_reason(v_reason);
  update public.events
  set status = 'pending', removed_at = case when p_abuse then now() end
  where id = p_event_id and status = 'approved';
  if not found then
    raise exception 'not_approved' using errcode = 'P0001';
  end if;
  perform private.set_audit_reason(null);
  update public.event_review set unpublish_reason = v_reason where event_id = p_event_id;
end;
$$;

-- All upcoming approved events of an account ('profile') or a page; one audit row per event.
create function public.unpublish_all(p_target_type text, p_target_id uuid, p_reason text)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_reason text := private.require_reason(p_reason);
  v_count integer;
begin
  if p_target_type not in ('profile', 'page') then
    raise exception 'invalid_target_type' using errcode = '22023';
  end if;
  perform private.set_audit_reason(v_reason);
  with hit as (
    update public.events set status = 'pending'
    where status = 'approved' and ends_at > now()
      and ((p_target_type = 'profile' and submitted_by = p_target_id)
           or (p_target_type = 'page' and host_page_id = p_target_id))
    returning id
  ), reviewed as (
    update public.event_review r set unpublish_reason = v_reason
    from hit where r.event_id = hit.id
    returning r.event_id
  )
  select count(*) into v_count from hit;
  perform private.set_audit_reason(null);
  return v_count;
end;
$$;

create function public.cancel_event(p_event_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.can_edit_event(p_event_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.events set cancelled_at = now()
  where id = p_event_id and status = 'approved' and cancelled_at is null;
  if not found then
    raise exception 'not_cancellable' using errcode = 'P0001';
  end if;
end;
$$;

create function public.get_submitter_contact(p_event_id uuid)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_email text;
begin
  select u.email into v_email
  from public.events e join auth.users u on u.id = e.submitted_by
  where e.id = p_event_id;
  perform private.audit('event.submitter_contact_viewed', 'events', p_event_id::text);
  return v_email;
end;
$$;

-- FR-ADM-11 / FR-VER-5: auto-published events and unreviewed edits, verified first.
create function public.published_without_review(p_days integer default 14)
returns table (
  audit_id bigint, at timestamptz, action text, actor_id uuid, event_id uuid, slug text, title text,
  status text, registration_url text, trusted boolean, before jsonb, after jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select a.id, a.at, a.action, a.actor_id, e.id, e.slug, e.title, e.status, e.registration_url,
         private.event_is_trusted(e.submitted_by, e.host_page_id) as trusted, a.before, a.after
  from public.audit_log a
  join public.events e on e.id::text = a.target_id
  where a.target_table = 'events'
    and a.action in ('event.auto_published', 'event.edited_unreviewed', 'event.section_edited_unreviewed')
    and a.at > now() - make_interval(days => least(greatest(coalesce(p_days, 14), 1), 90))
  order by 10 desc, 2 desc;      -- trusted first, newest first (positional: OUT params shadow names)
end;
$$;

-- FR-ADM-6: same SLT start date and title trigram similarity above 0.5.
create function public.possible_duplicates(p_event_id uuid)
returns table (event_id uuid, slug text, title text, status text, similarity real)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select o.id, o.slug, o.title, o.status, extensions.similarity(o.title, e.title)
  from public.events e
  join public.events o
    on o.id <> e.id
   and (o.starts_at at time zone 'Asia/Colombo')::date = (e.starts_at at time zone 'Asia/Colombo')::date
   and o.status in ('pending', 'approved')
  where e.id = p_event_id and extensions.similarity(o.title, e.title) > 0.5
  order by 5 desc;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Verification (FR-VER-1, -4)
-- ------------------------------------------------------------------------------------------------
create function public.set_verified(p_target_type text, p_target_id uuid, p_verified boolean, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_reason text := private.require_reason(p_reason);
begin
  if p_target_type = 'profile' then
    update public.profiles set verified = coalesce(p_verified, false) where id = p_target_id;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    perform private.audit(case when p_verified then 'profile.verified' else 'profile.unverified' end,
      'profiles', p_target_id::text, null, jsonb_build_object('verified', p_verified), v_reason);
  elsif p_target_type = 'page' then
    perform private.set_audit_reason(v_reason);
    update public.pages set verified = coalesce(p_verified, false), reconfirm_verification = false
    where id = p_target_id;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    perform private.set_audit_reason(null);
  else
    raise exception 'invalid_target_type' using errcode = '22023';
  end if;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Pages (FR-PAGE-3, FR-ADM-5)
-- ------------------------------------------------------------------------------------------------
create function public.approve_page(p_page_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
begin
  update public.pages set status = 'approved', approved_by = v_admin, approved_at = now()
  where id = p_page_id and status = 'pending';
  if not found then
    raise exception 'not_pending' using errcode = 'P0001';
  end if;
  update public.page_review set rejection_reason = null where page_id = p_page_id;
end;
$$;

create function public.reject_page(p_page_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_reason text := private.require_reason(p_reason);
begin
  perform private.set_audit_reason(v_reason);
  update public.pages set status = 'rejected' where id = p_page_id and status = 'pending';
  if not found then
    raise exception 'not_pending' using errcode = 'P0001';
  end if;
  perform private.set_audit_reason(null);
  insert into public.page_review (page_id, rejection_reason) values (p_page_id, v_reason)
  on conflict (page_id) do update set rejection_reason = excluded.rejection_reason, updated_at = now();
end;
$$;

create function public.link_page_institution(p_page_id uuid, p_institution_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
begin
  update public.pages set institution_id = p_institution_id where id = p_page_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- Moves A's events and followers to B, redirects /p/a to /p/b, then deletes A.
create function public.merge_page(p_from uuid, p_to uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_from public.pages;
  v_to public.pages;
begin
  select * into v_from from public.pages where id = p_from for update;
  select * into v_to from public.pages where id = p_to for update;
  if v_from.id is null or v_to.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_from.id = v_to.id then
    raise exception 'same_page' using errcode = '22023';
  end if;
  perform private.set_audit_reason('merge into ' || v_to.handle);
  update public.events set host_page_id = v_to.id where host_page_id = v_from.id;
  insert into public.page_follows (user_id, page_id, created_at)
  select user_id, v_to.id, created_at from public.page_follows where page_id = v_from.id
  on conflict do nothing;
  update public.ownership_transfers set status = 'cancelled', resolved_at = now()
  where target_type = 'page' and target_id = v_from.id and status = 'open';
  delete from public.slug_redirects where old_path = '/p/' || v_to.handle;
  update public.slug_redirects set new_path = '/p/' || v_to.handle where new_path = '/p/' || v_from.handle;
  insert into public.slug_redirects (old_path, new_path) values ('/p/' || v_from.handle, '/p/' || v_to.handle)
  on conflict (old_path) do update set new_path = excluded.new_path;
  delete from public.pages where id = v_from.id;
  perform private.audit('page.merged', 'pages', v_from.id::text, to_jsonb(v_from), jsonb_build_object('into', v_to.id));
  perform private.set_audit_reason(null);
end;
$$;

-- Owners list their pages (owner_id is not readable through the API).
create function public.my_pages()
returns setof public.pages
language sql stable security definer set search_path = ''
as $$
  select * from public.pages where owner_id = (select auth.uid()) order by name;
$$;

create function public.admin_list_pages(p_status text default null)
returns table (page public.pages, owner_handle text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select p, pr.handle
  from public.pages p left join public.profiles pr on pr.id = p.owner_id
  where p_status is null or p.status = p_status or (p_status = 'reconfirm' and p.reconfirm_verification)
  order by p.created_at;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Privileges
-- ------------------------------------------------------------------------------------------------
revoke execute on all functions in schema private, public from public;
grant execute on function
  public.start_transfer(text, uuid, text),
  public.cancel_transfer(uuid),
  public.respond_transfer(uuid, boolean),
  public.admin_transfer(text, uuid, uuid, text),
  public.approve_event(uuid),
  public.reject_event(uuid, text),
  public.unpublish_event(uuid, text, boolean),
  public.unpublish_all(text, uuid, text),
  public.cancel_event(uuid),
  public.get_submitter_contact(uuid),
  public.published_without_review(integer),
  public.possible_duplicates(uuid),
  public.set_verified(text, uuid, boolean, text),
  public.approve_page(uuid),
  public.reject_page(uuid, text),
  public.link_page_institution(uuid, uuid),
  public.merge_page(uuid, uuid),
  public.my_pages(),
  public.admin_list_pages(text)
to authenticated;
