-- Profiles (DR-1), private profile fields (DR-15) and institution requests (DR-17).
-- No email is stored in any table the API can read (FR-AUTH-2, NFR-PRIV-1).

-- Handles are restricted to [a-z0-9_] (lowercase), so plain text with a lowercase CHECK gives
-- case-insensitive uniqueness without citext and without citext operator lookups that would need
-- a search_path inside SECURITY DEFINER functions.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,30}$'),
  handle_changed_at timestamptz,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  avatar_url text check (private.is_https_url(avatar_url, 2000)),
  role text check (role in ('student', 'professional', 'organiser', 'other')),
  bio text check (char_length(bio) <= 160),
  organisation text check (char_length(organisation) <= 80),
  links jsonb not null default '{}'::jsonb check (
    jsonb_typeof(links) = 'object'
    and (links - array['linkedin', 'github', 'website']) = '{}'::jsonb
    and (not links ? 'linkedin' or (jsonb_typeof(links -> 'linkedin') = 'string'
         and links ->> 'linkedin' ~ '^https://(www\.)?linkedin\.com/in/[A-Za-z0-9_%-]{1,100}/?$'))
    and (not links ? 'github' or (jsonb_typeof(links -> 'github') = 'string'
         and links ->> 'github' ~ '^https://github\.com/[A-Za-z0-9-]{1,39}/?$'))
    and (not links ? 'website' or (jsonb_typeof(links -> 'website') = 'string'
         and private.is_https_url(links ->> 'website', 300)))),
  onboarded_at timestamptz,
  age_confirmed_at timestamptz,
  verified boolean not null default false,      -- admin-only, through set_verified (FR-VER-1)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table public.profiles enable row level security;

create table public.profile_private (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  city text references public.cities (slug) on update cascade,
  interests text[] not null default '{}' check (cardinality(interests) <= 13 and array_position(interests, null) is null),
  institution_id uuid references public.institutions (id) on delete set null,
  show_institution boolean not null default false,
  show_going boolean not null default false,
  institution_seen_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.profile_private enable row level security;
create index profile_private_institution_idx on public.profile_private (institution_id);

create table public.institution_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  status text not null default 'open' check (status in ('open', 'accepted', 'declined')),
  institution_id uuid references public.institutions (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null
);
alter table public.institution_requests enable row level security;
create index institution_requests_user_idx on public.institution_requests (user_id, created_at desc);
create index institution_requests_open_idx on public.institution_requests (created_at) where status = 'open';

-- ------------------------------------------------------------------------------------------------
-- Profile creation from auth.users (FR-AUTH-2). The avatar refreshes on every sign-in, because
-- Supabase rewrites raw_user_meta_data from the provider each time.
-- ------------------------------------------------------------------------------------------------
create function private.avatar_from_meta(p_meta jsonb)
returns text
language sql immutable set search_path = ''
as $$
  select case when a ~ '^https://[^\s<>"''\\]+$' and char_length(a) <= 2000 then a end
  from (select coalesce(p_meta ->> 'avatar_url', p_meta ->> 'picture') as a) as x;
$$;

create function private.suggest_handle(p_name text)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_base text := left(btrim(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '_', 'g'), '_'), 24);
  v_candidate text;
  v_i integer := 1;
begin
  if char_length(v_base) < 3 or private.is_reserved_handle(v_base) then
    v_base := 'user';
  end if;
  v_candidate := v_base;
  while private.is_reserved_handle(v_candidate)
     or exists (select 1 from public.profiles where handle = v_candidate) loop
    v_i := v_i + 1;
    if v_i > 500 then
      v_candidate := 'user' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
      exit;
    end if;
    v_candidate := left(v_base, 30 - char_length(v_i::text)) || v_i::text;
  end loop;
  return v_candidate;
end;
$$;

create function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  -- Never fall back to the email local part: it would publish part of the email address.
  v_name text := left(coalesce(nullif(btrim(v_meta ->> 'full_name'), ''), nullif(btrim(v_meta ->> 'name'), ''),
                               'Techhub user'), 80);
begin
  insert into public.profiles (id, handle, display_name, avatar_url)
  values (new.id, private.suggest_handle(v_name), v_name, private.avatar_from_meta(v_meta))
  on conflict (id) do nothing;
  insert into public.profile_private (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.refresh_avatar()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles
  set avatar_url = private.avatar_from_meta(new.raw_user_meta_data)
  where id = new.id
    and avatar_url is distinct from private.avatar_from_meta(new.raw_user_meta_data);
  return new;
end;
$$;
create trigger on_auth_user_meta_updated after update of raw_user_meta_data on auth.users
  for each row execute function private.refresh_avatar();

-- ------------------------------------------------------------------------------------------------
-- Profile edit rules (FR-PRO-2, FR-PRO-4, FR-AUTH-9)
-- ------------------------------------------------------------------------------------------------
create function private.profiles_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.id := old.id;
  new.created_at := old.created_at;
  if auth.uid() is not null and not private.is_admin() then
    if new.handle is distinct from old.handle then
      if private.is_reserved_handle(new.handle) then
        raise exception 'reserved_handle' using errcode = '22023';
      end if;
      if old.handle_changed_at is not null and old.handle_changed_at > now() - interval '30 days' then
        raise exception 'rate_limited' using errcode = 'P0001', detail = 'handle can change once per 30 days';
      end if;
      new.handle_changed_at := now();
    end if;
    if new.display_name is distinct from old.display_name and private.is_reserved_display_name(new.display_name) then
      raise exception 'reserved_name' using errcode = '22023';
    end if;
    -- Timestamps the user can set but not backdate.
    if new.onboarded_at is distinct from old.onboarded_at and new.onboarded_at is not null then
      new.onboarded_at := now();
    end if;
    if new.age_confirmed_at is distinct from old.age_confirmed_at and new.age_confirmed_at is not null then
      new.age_confirmed_at := now();
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger profiles_before_update before update on public.profiles
  for each row execute function private.profiles_before_update();

create function private.profile_private_validate()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- On insert, user_id is not grantable (it defaults to auth.uid()) and RLS checks it.
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
  end if;
  new.interests := array(select distinct t from unnest(new.interests) as t order by 1);
  if exists (select 1 from unnest(new.interests) as t
             where not exists (select 1 from public.topics where slug = t)) then
    raise exception 'unknown_topic' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger profile_private_validate before insert or update on public.profile_private
  for each row execute function private.profile_private_validate();

create function private.institution_requests_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return new;
  end if;
  new.user_id := v_uid;
  new.status := 'open';
  new.institution_id := null;
  new.resolved_at := null;
  new.resolved_by := null;
  new.created_at := now();
  new.name := btrim(new.name);
  perform pg_advisory_xact_lock(hashtextextended('institution_requests:' || v_uid::text, 0));
  if (select count(*) from public.institution_requests
      where user_id = v_uid and created_at > now() - interval '1 day') >= 3 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger institution_requests_before_insert before insert on public.institution_requests
  for each row execute function private.institution_requests_before_insert();

-- ------------------------------------------------------------------------------------------------
-- RLS and grants
-- ------------------------------------------------------------------------------------------------
create policy profiles_read on public.profiles for select to anon, authenticated
  using (deleted_at is null or id = (select auth.uid()) or private.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy profile_private_read on public.profile_private for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());
create policy profile_private_insert_own on public.profile_private for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy profile_private_update_own on public.profile_private for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy institution_requests_read on public.institution_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.is_admin());
create policy institution_requests_insert_own on public.institution_requests for insert to authenticated
  with check (user_id = (select auth.uid()));

revoke all on public.profiles, public.profile_private, public.institution_requests from anon, authenticated;
-- Public columns only; deleted_at and age_confirmed_at stay unreadable through the API.
grant select (id, handle, display_name, avatar_url, role, bio, organisation, links, verified, created_at)
  on public.profiles to anon;
grant select (id, handle, display_name, avatar_url, role, bio, organisation, links, verified, created_at,
              handle_changed_at, onboarded_at)
  on public.profiles to authenticated;
grant update (handle, display_name, role, bio, organisation, links, onboarded_at, age_confirmed_at)
  on public.profiles to authenticated;

grant select on public.profile_private to authenticated;
grant insert (city, interests, institution_id, show_institution, show_going) on public.profile_private to authenticated;
grant update (city, interests, institution_id, show_institution, show_going, institution_seen_at)
  on public.profile_private to authenticated;

grant select on public.institution_requests to authenticated;
grant insert (name) on public.institution_requests to authenticated;

-- New functions get EXECUTE for PUBLIC by default; take it away. Earlier explicit grants stay.
revoke execute on all functions in schema private, public from public;
