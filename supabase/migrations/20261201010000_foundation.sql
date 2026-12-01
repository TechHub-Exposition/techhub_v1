-- Foundation: extensions, the private helper schema, roles, the audit log and shared helpers.
--
-- Conventions for every migration in this schema (see CLAUDE.md, SRS §7, threat model §2.4, §3):
--   * RLS is enabled on a table in the migration that creates it, with explicit grants.
--   * Postgres's global default gives EXECUTE on new functions to PUBLIC, and a per-schema
--     ALTER DEFAULT PRIVILEGES cannot take that away. So every migration ends with
--     `revoke execute on all functions in schema private, public from public` and grants EXECUTE
--     to anon/authenticated only where needed. A pgTAP test pins the allowlist.
--   * SECURITY DEFINER functions: SET search_path = '', fully qualified names, explicit
--     auth.uid() checks.
--   * Errors the app maps to messages: 'forbidden' (42501), 'rate_limited' (P0001),
--     'not_found' (P0002), anything invalid (22023) with a short snake_case message.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists pg_jsonschema with schema extensions;

-- RLS policies call private.is_admin() and friends as the querying role, so API roles need USAGE
-- on the schema. The schema is not exposed by the Data API, and EXECUTE is granted per function.
grant usage on schema private to anon, authenticated, service_role;

-- ------------------------------------------------------------------------------------------------
-- Roles (SEC-2, DR-2). No grants and no policies: only migrations or SQL run by the lead write it.
-- ------------------------------------------------------------------------------------------------
create table public.user_roles (
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'author')),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);
alter table public.user_roles enable row level security;
revoke all on public.user_roles from anon, authenticated;

create function private.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = 'admin'
  );
$$;

create function private.has_role(p_role text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = p_role
  );
$$;

-- ------------------------------------------------------------------------------------------------
-- Audit log (DR-8, FR-ADM-8, SEC-10). Append-only: admins read, nobody writes through the API.
-- ------------------------------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,                                  -- auth.uid(); no FK so rows outlive accounts
  db_user text not null default session_user,     -- who ran it when there is no JWT (SQL, CI)
  action text not null,
  target_table text not null,
  target_id text,
  reason text,
  before jsonb,
  after jsonb
);
alter table public.audit_log enable row level security;
create index audit_log_target_idx on public.audit_log (target_table, target_id, at desc);
create index audit_log_action_idx on public.audit_log (action, at desc);
create index audit_log_actor_idx on public.audit_log (actor_id, at desc);

create policy audit_log_admin_read on public.audit_log
  for select to authenticated using (private.is_admin());
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;

-- RPCs pass a human reason to the trigger that writes the audit row (one row per change).
create function private.set_audit_reason(p_reason text)
returns void
language sql volatile set search_path = ''
as $$
  select pg_catalog.set_config('techhub.audit_reason', coalesce(p_reason, ''), true);
$$;

create function private.audit(
  p_action text, p_table text, p_target_id text,
  p_before jsonb default null, p_after jsonb default null, p_reason text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  insert into public.audit_log (actor_id, action, target_table, target_id, reason, before, after)
  values (
    auth.uid(), p_action, p_table, p_target_id,
    coalesce(p_reason, nullif(pg_catalog.current_setting('techhub.audit_reason', true), '')),
    p_before, p_after);
end;
$$;

-- {before: {...}, after: {...}} restricted to keys whose values differ.
create function private.diff(p_old jsonb, p_new jsonb, p_ignore text[] default '{}')
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'before', coalesce(jsonb_object_agg(d.k, p_old -> d.k), '{}'::jsonb),
    'after', coalesce(jsonb_object_agg(d.k, p_new -> d.k), '{}'::jsonb))
  from (
    select k.k from jsonb_object_keys(coalesce(p_old, '{}'::jsonb) || coalesce(p_new, '{}'::jsonb)) as k (k)
    where not (k.k = any (p_ignore)) and (p_old -> k.k) is distinct from (p_new -> k.k)
  ) as d;
$$;

create function private.user_roles_audit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.audit(
    'user_roles.' || lower(tg_op), 'user_roles',
    coalesce(new.user_id, old.user_id)::text,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end;
$$;
create trigger user_roles_audit after insert or update or delete on public.user_roles
  for each row execute function private.user_roles_audit();

-- ------------------------------------------------------------------------------------------------
-- Shared helpers
-- ------------------------------------------------------------------------------------------------
create function private.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- The set of links in a text (markdown description, JSON details), for link-change detection
-- (FR-SUB-8, FR-VER-3, threat model "links hidden in type details").
create function private.url_set(p_text text)
returns text[]
language sql immutable set search_path = ''
as $$
  select coalesce(array(
    select distinct m[1]
    from regexp_matches(coalesce(p_text, ''), '((?:https?://|www\.)[^\s)>\]"''<]+)', 'gi') as m
    order by 1), '{}');
$$;

-- Lowercase ASCII slug; '' when nothing survives (e.g. a Sinhala or Tamil title).
create function private.slugify(p_text text, p_max int default 80)
returns text
language sql immutable set search_path = ''
as $$
  select btrim(left(btrim(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', '-', 'g'), '-'), p_max), '-');
$$;

-- Handles of users and pages share one reserved list (FR-PRO-2, FR-PAGE-2).
create function private.is_reserved_handle(p_handle text)
returns boolean
language sql immutable set search_path = ''
as $$
  select lower(p_handle) = any (array[
      'about', 'account', 'admin', 'administrator', 'api', 'app', 'articles', 'assets', 'auth',
      'calendar', 'contact', 'e', 'edit', 'events', 'feed', 'guidelines', 'help', 'i', 'login',
      'logout', 'me', 'mod', 'moderator', 'new', 'null', 'official', 'p', 'pages', 'privacy',
      'robots', 'root', 'search', 'settings', 'signin', 'signup', 'sitemap', 'staff', 'static',
      'submit', 'support', 'system', 'team', 'terms', 'u', 'undefined', 'users'])
    or lower(p_handle) ~ '(admin|techhub|exposition|moderator)';
$$;

-- Display names may not claim authority (FR-AUTH-9, OI-12).
create function private.is_reserved_display_name(p_name text)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(p_name, '') ~* '(admin|techhub|exposition|moderator)' or coalesce(p_name, '') ~ '[✓✔☑✅]';
$$;

-- Pure validators used in CHECK constraints. CHECK expressions run with the writer's privileges,
-- so these are executable by the API roles (they read nothing).
create function private.is_https_url(p_url text, p_max int default 500)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_url is null or (p_url ~ '^https://[^\s<>"''\\]+$' and char_length(p_url) <= p_max);
$$;

create function private.is_storage_path(p_path text)
returns boolean
language sql immutable set search_path = ''
as $$
  -- <bucket-folder>/<auth uid>/<uuid>.<ext>, as written by the upload flow (FR-SUB-6).
  select p_path is null
    or p_path ~ '^[a-z0-9-]{3,40}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|png|jpg|jpeg)$';
$$;

-- ------------------------------------------------------------------------------------------------
-- Privileges
-- ------------------------------------------------------------------------------------------------
revoke execute on all functions in schema private, public from public;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.is_https_url(text, int) to anon, authenticated, service_role;
grant execute on function private.is_storage_path(text) to anon, authenticated, service_role;
