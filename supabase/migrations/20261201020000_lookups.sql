-- Lookup tables: cities, event types and subtypes, topics, institutions, landing copy, redirects.
-- Reference rows are in the next migration (seed_lookups), kept apart so they are easy to change.

-- ------------------------------------------------------------------------------------------------
-- Cities (DR-4)
-- ------------------------------------------------------------------------------------------------
create table public.cities (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  district text check (char_length(district) <= 40),
  sort integer not null default 0
);
alter table public.cities enable row level security;

-- ------------------------------------------------------------------------------------------------
-- Event types (DR-3). Written only by migrations / `make types-sync`, never through the API.
-- ------------------------------------------------------------------------------------------------
create table public.event_types (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  sort integer not null default 0,
  schema_org_type text not null default 'Event'
    check (schema_org_type in ('Event', 'EducationEvent', 'BusinessEvent', 'SocialEvent', 'ExhibitionEvent')),
  sections text[] not null default '{}'
    check (sections <@ array['people', 'schedule', 'orgs', 'prizes', 'faq']),
  section_labels jsonb not null default '{}'::jsonb check (jsonb_typeof(section_labels) = 'object'),
  -- JSON Schema for events.details. Keys ending in _url are the only places a link may appear.
  details_schema jsonb not null
    default '{"type": "object", "additionalProperties": false, "properties": {}}'::jsonb
    check (jsonb_typeof(details_schema) = 'object')
);
alter table public.event_types enable row level security;

-- ------------------------------------------------------------------------------------------------
-- Event subtypes (DR-25). Admins manage name/slug/sort; details_schema by migration only.
-- ------------------------------------------------------------------------------------------------
create table public.event_subtypes (
  type text not null references public.event_types (slug) on update cascade,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  sort integer not null default 0,
  -- {"properties": {...}} merged into the type's details schema.
  details_schema jsonb not null default '{"properties": {}}'::jsonb
    check (jsonb_typeof(details_schema) = 'object'),
  primary key (type, slug)
);
alter table public.event_subtypes enable row level security;

-- ------------------------------------------------------------------------------------------------
-- Topics (DR-26)
-- ------------------------------------------------------------------------------------------------
create table public.topics (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 40),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  sort integer not null default 0
);
alter table public.topics enable row level security;

-- ------------------------------------------------------------------------------------------------
-- Institutions (DR-16)
-- ------------------------------------------------------------------------------------------------
create table public.institutions (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  short_name text check (char_length(short_name) <= 20),
  kind text not null check (kind in ('university', 'institute', 'other')),
  city text references public.cities (slug) on update cascade,
  website text check (private.is_https_url(website, 300)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.institutions enable row level security;
create trigger institutions_touch before update on public.institutions
  for each row execute function private.touch_updated_at();

-- ------------------------------------------------------------------------------------------------
-- Landing page copy (DR-27) and redirects (DR-28)
-- ------------------------------------------------------------------------------------------------
create table public.landing_copy (
  facet text not null check (facet in ('type', 'subtype', 'city', 'topic', 'institution')),
  key text not null check (key ~ '^[a-z0-9]+([/-][a-z0-9]+)*$' and char_length(key) <= 100),
  intro_md text not null check (char_length(intro_md) <= 10000),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (facet, key)
);
alter table public.landing_copy enable row level security;
create trigger landing_copy_touch before update on public.landing_copy
  for each row execute function private.touch_updated_at();

create table public.slug_redirects (
  -- Same-origin paths only, so a redirect can never point off-site (threat model checklist).
  old_path text primary key check (old_path ~ '^/[a-z0-9_/-]{1,200}$'),
  new_path text not null check (new_path ~ '^/[a-z0-9_/-]{1,200}$' and new_path <> old_path),
  created_at timestamptz not null default now()
);
alter table public.slug_redirects enable row level security;

-- ------------------------------------------------------------------------------------------------
-- RLS and grants: public read everywhere; admin writes where the SRS allows it.
-- ------------------------------------------------------------------------------------------------
create policy cities_read on public.cities for select to anon, authenticated using (true);
create policy cities_admin_insert on public.cities for insert to authenticated with check (private.is_admin());
create policy cities_admin_update on public.cities for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy cities_admin_delete on public.cities for delete to authenticated using (private.is_admin());

create policy event_types_read on public.event_types for select to anon, authenticated using (true);

create policy event_subtypes_read on public.event_subtypes for select to anon, authenticated using (true);
create policy event_subtypes_admin_insert on public.event_subtypes for insert to authenticated
  with check (private.is_admin());
create policy event_subtypes_admin_update on public.event_subtypes for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy event_subtypes_admin_delete on public.event_subtypes for delete to authenticated
  using (private.is_admin());

create policy topics_read on public.topics for select to anon, authenticated using (true);
create policy topics_admin_insert on public.topics for insert to authenticated with check (private.is_admin());
create policy topics_admin_update on public.topics for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy topics_admin_delete on public.topics for delete to authenticated using (private.is_admin());

create policy institutions_read on public.institutions for select to anon, authenticated using (true);
create policy institutions_admin_insert on public.institutions for insert to authenticated
  with check (private.is_admin());
create policy institutions_admin_update on public.institutions for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy institutions_admin_delete on public.institutions for delete to authenticated
  using (private.is_admin());

create policy landing_copy_read on public.landing_copy for select to anon, authenticated using (true);
create policy landing_copy_admin_insert on public.landing_copy for insert to authenticated
  with check (private.is_admin());
create policy landing_copy_admin_update on public.landing_copy for update to authenticated
  using (private.is_admin()) with check (private.is_admin());
create policy landing_copy_admin_delete on public.landing_copy for delete to authenticated
  using (private.is_admin());

create policy slug_redirects_read on public.slug_redirects for select to anon, authenticated using (true);

revoke all on public.cities, public.event_types, public.event_subtypes, public.topics,
  public.institutions, public.landing_copy, public.slug_redirects from anon, authenticated;
grant select on public.cities, public.event_types, public.event_subtypes, public.topics,
  public.institutions, public.landing_copy, public.slug_redirects to anon, authenticated;
grant insert, update (name, district, sort), delete on public.cities to authenticated;
grant insert (type, slug, name, sort), update (name, sort), delete on public.event_subtypes to authenticated;
grant insert, update (name, sort), delete on public.topics to authenticated;
grant insert (slug, name, short_name, kind, city, website),
  update (slug, name, short_name, kind, city, website), delete on public.institutions to authenticated;
grant insert (facet, key, intro_md), update (intro_md), delete on public.landing_copy to authenticated;

