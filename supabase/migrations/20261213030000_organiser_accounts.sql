-- Organiser accounts (FR-ORG-1..5, DR-30; SRS v0.8.8). Lead decision 2026-12-13: only Techhub
-- admins and approved organisers create pages, and only a page's owners and admins submit events,
-- always under that page. Students join a page as page admins (FR-PAGE-7).
--
-- Organiser status is a row in public.user_roles (role 'organiser'), written only by the admin RPC
-- below. profiles.role = 'organiser' is self-declared and grants nothing (SEC-2).

-- ------------------------------------------------------------------------------------------------
-- 1. The organiser role
-- ------------------------------------------------------------------------------------------------
alter table public.user_roles drop constraint user_roles_role_check;
alter table public.user_roles add constraint user_roles_role_check
  check (role in ('admin', 'author', 'organiser'));

create function private.is_organiser()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = 'organiser'
  );
$$;

-- UX gate for /submit, /me/pages and the page's Submit event button. Every write is still
-- authorized by the triggers and policies below.
create function public.my_publishing_rights()
returns table (is_admin boolean, is_organiser boolean)
language sql stable security definer set search_path = ''
as $$
  select private.is_admin(), private.is_organiser();
$$;

-- ------------------------------------------------------------------------------------------------
-- 2. Organiser requests (DR-30)
-- ------------------------------------------------------------------------------------------------
create table public.organiser_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  org_name text not null check (char_length(btrim(org_name)) between 2 and 120),
  org_role text not null check (char_length(btrim(org_role)) between 2 and 80),
  link text check (private.is_https_url(link, 300)),
  status text not null default 'open' check (status in ('open', 'approved', 'declined')),
  decline_reason text check (char_length(decline_reason) <= 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null
);
alter table public.organiser_requests enable row level security;
create index organiser_requests_user_idx on public.organiser_requests (user_id, created_at desc);
create unique index organiser_requests_one_open_idx on public.organiser_requests (user_id) where status = 'open';
create index organiser_requests_open_idx on public.organiser_requests (created_at) where status = 'open';

-- Requesters read their own requests (to see the status and a decline reason); admins read all.
-- No direct writes: request_organiser() and resolve_organiser_request() only.
create policy organiser_requests_read on public.organiser_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());
revoke all on public.organiser_requests from anon, authenticated;
grant select on public.organiser_requests to authenticated;

create function public.request_organiser(p_org_name text, p_org_role text, p_link text default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if private.is_organiser() then
    raise exception 'already_organiser' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('organiser_requests:' || v_uid::text, 0));
  if exists (select 1 from public.organiser_requests where user_id = v_uid and status = 'open') then
    raise exception 'request_open' using errcode = '23505';
  end if;
  if (select count(*) from public.organiser_requests
      where user_id = v_uid and created_at > now() - interval '30 days') >= 3 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.organiser_requests (user_id, org_name, org_role, link)
  values (v_uid, btrim(p_org_name), btrim(p_org_role), nullif(btrim(coalesce(p_link, '')), ''))
  returning id into v_id;
  perform private.audit('organiser_request.created', 'organiser_requests', v_id::text, null,
    jsonb_build_object('org_name', btrim(p_org_name)));
  return v_id;
end;
$$;

create function public.resolve_organiser_request(p_request_id uuid, p_action text, p_reason text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_req public.organiser_requests;
begin
  select * into v_req from public.organiser_requests where id = p_request_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_req.status <> 'open' then
    raise exception 'request_not_open' using errcode = '22023';
  end if;
  if p_action = 'approve' then
    insert into public.user_roles (user_id, role) values (v_req.user_id, 'organiser')
    on conflict (user_id, role) do nothing;
    update public.organiser_requests set status = 'approved', resolved_at = now(), resolved_by = v_admin
    where id = p_request_id;
    perform private.audit('organiser_request.approved', 'organiser_requests', p_request_id::text);
  elsif p_action = 'decline' then
    update public.organiser_requests
    set status = 'declined', decline_reason = private.require_reason(p_reason),
        resolved_at = now(), resolved_by = v_admin
    where id = p_request_id;
    perform private.audit('organiser_request.declined', 'organiser_requests', p_request_id::text,
      null, null, btrim(p_reason));
  else
    raise exception 'invalid_action' using errcode = '22023';
  end if;
end;
$$;

-- Revoking stops new pages; pages and memberships the user already has are untouched.
create function public.revoke_organiser(p_user_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reason text;
begin
  perform private.require_admin();
  v_reason := private.require_reason(p_reason);
  perform private.set_audit_reason(v_reason);
  delete from public.user_roles where user_id = p_user_id and role = 'organiser';
  if not found then
    perform private.set_audit_reason(null);
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.set_audit_reason(null);
end;
$$;

create function public.admin_list_organiser_requests(p_status text default 'open')
returns table (
  id uuid, user_id uuid, handle text, display_name text, org_name text, org_role text, link text,
  status text, decline_reason text, created_at timestamptz, resolved_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select r.id, r.user_id, p.handle, p.display_name, r.org_name, r.org_role, r.link, r.status,
         r.decline_reason, r.created_at, r.resolved_at
  from public.organiser_requests r
  join public.profiles p on p.id = r.user_id
  where p_status is null or r.status = p_status
  order by r.created_at;
end;
$$;

create function public.admin_list_organisers()
returns table (user_id uuid, handle text, display_name text, granted_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select ur.user_id, p.handle, p.display_name, ur.granted_at
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.role = 'organiser'
  order by ur.granted_at desc;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 3. Pages: only admins and organisers create them (FR-PAGE-2 as amended)
-- ------------------------------------------------------------------------------------------------
-- Separate trigger so the long pages_before_insert body stays as it is. Trigger names fire in
-- alphabetical order, so this runs first and fails before the rate limit or handle checks.
create function private.pages_require_organiser()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null and not private.is_admin() and not private.is_organiser() then
    raise exception 'organiser_required' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger pages_a_require_organiser before insert on public.pages
  for each row execute function private.pages_require_organiser();

drop policy pages_insert on public.pages;
create policy pages_insert on public.pages for insert to authenticated
  with check ((created_by = (select auth.uid()) or created_by is null)
              and (private.is_admin() or private.is_organiser()));

-- ------------------------------------------------------------------------------------------------
-- 4. Events: only under a page the caller is a member of; no host-less events except by admins
-- ------------------------------------------------------------------------------------------------
-- Membership of the page is already checked in events_before_insert/_update (FR-PAGE-7). This adds
-- the missing case: a host-less ("Just me") event, or clearing the host page of an existing event.
-- Host-less events that already exist keep working for their submitters (they can edit them).
create function private.events_require_host_page()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or private.is_admin() or new.host_page_id is not null then
    return new;
  end if;
  if tg_op = 'INSERT' or old.host_page_id is not null then
    raise exception 'host_page_required' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger events_a_require_host_page before insert or update of host_page_id on public.events
  for each row execute function private.events_require_host_page();

drop policy events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (submitted_by = (select auth.uid())
              and (host_page_id is not null or private.is_admin()));

-- ------------------------------------------------------------------------------------------------
-- Grants
-- ------------------------------------------------------------------------------------------------
revoke execute on all functions in schema private, public from public;
grant execute on function private.is_organiser() to authenticated;
grant execute on function public.my_publishing_rights() to authenticated;
grant execute on function public.request_organiser(text, text, text) to authenticated;
grant execute on function public.resolve_organiser_request(uuid, text, text) to authenticated;
grant execute on function public.revoke_organiser(uuid, text) to authenticated;
grant execute on function public.admin_list_organiser_requests(text) to authenticated;
grant execute on function public.admin_list_organisers() to authenticated;
