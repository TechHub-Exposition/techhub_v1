-- Events (DR-6) and private review data (DR-7): status lifecycle (SRS §4), forced pending on
-- insert (FR-SUB-3), trusted publishing (FR-VER-2), re-review on sensitive and link edits
-- (FR-SUB-8, FR-VER-3), DB-validated details (FR-TYPE-8), submission rate limit (FR-SUB-5).

create table public.events (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 140),
  type text not null references public.event_types (slug) on update cascade,
  subtype text,
  topics text[] not null check (cardinality(topics) between 1 and 3 and array_position(topics, null) is null),
  title text not null check (char_length(btrim(title)) between 5 and 120),
  summary text not null check (char_length(btrim(summary)) between 20 and 300),
  description_md text check (char_length(description_md) <= 10000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  previous_starts_at timestamptz,
  mode text not null check (mode in ('in_person', 'online', 'hybrid')),
  venue_name text check (char_length(btrim(venue_name)) between 1 and 120),
  address text check (char_length(address) <= 300),
  city text references public.cities (slug) on update cascade,
  online_url text check (private.is_https_url(online_url)),
  registration_mode text not null check (registration_mode in ('url', 'none')),
  registration_url text check (private.is_https_url(registration_url)),
  price_lkr integer check (price_lkr >= 0),
  capacity integer check (capacity between 1 and 100000),
  tags text[] not null default '{}' check (cardinality(tags) <= 5 and array_position(tags, null) is null),
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 4096),
  cover_path text check (private.is_storage_path(cover_path)),
  host_page_id uuid references public.pages (id) on delete set null,
  host_page_suggestion text check (char_length(host_page_suggestion) <= 120),
  host_institution_id uuid references public.institutions (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  auto_approved boolean not null default false,
  cancelled_at timestamptz,
  removed_at timestamptz,       -- unpublished for abuse: the route answers 410 (FR-SEO-10)
  submitted_by uuid references public.profiles (id) on delete set null,   -- the owner
  created_by uuid references public.profiles (id) on delete set null,     -- never changes
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,      -- first set at first approval and never cleared: locks the slug
  search tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A')
    || setweight(to_tsvector('english'::regconfig, coalesce(summary, '')), 'B')
    || setweight(array_to_tsvector(tags), 'C')) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_time_order check (ends_at > starts_at),
  constraint events_subtype_fk foreign key (type, subtype)
    references public.event_subtypes (type, slug) on update cascade,
  constraint events_registration check (
    (registration_mode = 'url' and registration_url is not null)
    or (registration_mode = 'none' and registration_url is null)),
  constraint events_location check (mode = 'online' or (city is not null and venue_name is not null))
);
alter table public.events enable row level security;

create index events_status_starts_idx on public.events (status, starts_at);
create index events_type_idx on public.events (type, subtype, starts_at);
create index events_city_idx on public.events (city, starts_at);
create index events_institution_idx on public.events (host_institution_id, starts_at);
create index events_host_page_idx on public.events (host_page_id, starts_at);
create index events_submitted_by_idx on public.events (submitted_by, created_at desc);
create index events_created_by_idx on public.events (created_by, created_at desc);
create index events_search_idx on public.events using gin (search);
create index events_tags_idx on public.events using gin (tags);
create index events_topics_idx on public.events using gin (topics);
create index events_title_trgm_idx on public.events using gin (title extensions.gin_trgm_ops);

create table public.event_review (
  event_id uuid primary key references public.events (id) on delete cascade,
  submitter_note text check (char_length(submitter_note) <= 1000),   -- "note to admins"
  admin_note text check (char_length(admin_note) <= 2000),
  rejection_reason text check (char_length(rejection_reason) <= 1000),
  unpublish_reason text check (char_length(unpublish_reason) <= 1000),
  previous_snapshot jsonb,      -- last approved version, for the admin diff (FR-ADM-2)
  updated_at timestamptz not null default now()
);
alter table public.event_review enable row level security;

-- ------------------------------------------------------------------------------------------------
-- Ownership helpers
-- ------------------------------------------------------------------------------------------------

-- Event-owner rights: the submitter or the host page's owner (FR-PAGE-4). T2 adds page admins here.
create function private.is_event_owner(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.events e
    left join public.pages p on p.id = e.host_page_id
    where e.id = p_event_id
      and (e.submitted_by = (select auth.uid()) or p.owner_id = (select auth.uid())));
$$;

create function private.can_edit_event(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null and (private.is_admin() or private.is_event_owner(p_event_id));
$$;

-- FR-VER-2: a "Just me" event of a verified account, or an event of a verified page whose owner
-- is the submitter.
create function private.event_is_trusted(p_submitted_by uuid, p_host_page_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when p_host_page_id is null then
      exists (select 1 from public.profiles where id = p_submitted_by and verified)
    else
      exists (select 1 from public.pages
              where id = p_host_page_id and verified and status = 'approved' and owner_id = p_submitted_by)
  end;
$$;

create function private.event_slug(p_title text, p_starts_at timestamptz, p_id uuid)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_base text := private.slugify(p_title, 100);
  v_candidate text;
  v_i integer := 1;
begin
  if v_base = '' then
    v_base := 'event';
  end if;
  v_base := v_base || '-' || to_char(p_starts_at at time zone 'Asia/Colombo', 'YYYY-MM-DD');
  v_candidate := v_base;
  while exists (select 1 from public.events where slug = v_candidate and id is distinct from p_id) loop
    v_i := v_i + 1;
    v_candidate := v_base || '-' || v_i::text;
  end loop;
  return v_candidate;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Validation (runs first: trigger names fire in alphabetical order)
-- ------------------------------------------------------------------------------------------------
create function private.events_validate()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_schema jsonb;
  v_sub_props jsonb;
begin
  new.title := btrim(new.title);
  new.summary := btrim(new.summary);

  if tg_op = 'INSERT' or new.topics is distinct from old.topics then
    if cardinality(array(select distinct t from unnest(new.topics) as t)) <> cardinality(new.topics) then
      raise exception 'duplicate_topic' using errcode = '22023';
    end if;
    if exists (select 1 from unnest(new.topics) as t where not exists (select 1 from public.topics where slug = t)) then
      raise exception 'unknown_topic' using errcode = '22023';
    end if;
  end if;

  if tg_op = 'INSERT' or new.tags is distinct from old.tags then
    new.tags := array(select distinct lower(btrim(t)) from unnest(new.tags) as t);
    if exists (select 1 from unnest(new.tags) as t where char_length(t) not between 2 and 24) then
      raise exception 'invalid_tag' using errcode = '22023';
    end if;
  end if;

  -- FR-TYPE-8 / SEC-17: details must match the type's (and subtype's) JSON Schema, and only
  -- *_url fields may hold a link.
  if tg_op = 'INSERT' or new.details is distinct from old.details
     or new.type is distinct from old.type or new.subtype is distinct from old.subtype then
    select details_schema into v_schema from public.event_types where slug = new.type;
    if new.subtype is not null then
      select details_schema -> 'properties' into v_sub_props
      from public.event_subtypes where type = new.type and slug = new.subtype;
      v_schema := jsonb_set(v_schema, '{properties}',
        coalesce(v_schema -> 'properties', '{}'::jsonb) || coalesce(v_sub_props, '{}'::jsonb));
    end if;
    if v_schema is not null and not extensions.jsonb_matches_schema(v_schema::json, new.details) then
      raise exception 'invalid_details' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_each(new.details) as d
               where d.key !~ '_url$' and d.value::text ~* '(https?:|www\.)') then
      raise exception 'invalid_details' using errcode = '22023', detail = 'links only in *_url fields';
    end if;
  end if;
  return new;
end;
$$;
create trigger events_a_validate before insert or update on public.events
  for each row execute function private.events_validate();

-- ------------------------------------------------------------------------------------------------
-- Insert: force ownership and status; decide trusted publishing
-- ------------------------------------------------------------------------------------------------
create function private.events_before_insert()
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
       and (v_page.owner_id is distinct from v_uid or v_page.status is distinct from 'approved') then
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
create trigger events_b_before_insert before insert on public.events
  for each row execute function private.events_before_insert();

create function private.events_after_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.event_review (event_id) values (new.id) on conflict (event_id) do nothing;
  perform private.audit(
    case
      when new.auto_approved then 'event.auto_published'
      when auth.uid() is null then 'event.imported'
      when new.status = 'approved' then 'event.admin_created'
      else 'event.submitted'
    end,
    'events', new.id::text, null,
    jsonb_build_object('slug', new.slug, 'title', new.title, 'status', new.status,
                       'host_page_id', new.host_page_id, 'registration_url', new.registration_url));
  return null;
end;
$$;
create trigger events_after_insert after insert on public.events
  for each row execute function private.events_after_insert();

-- ------------------------------------------------------------------------------------------------
-- Update: re-review rules (FR-SUB-8, FR-VER-3), slug lock (FR-SEO-7), reschedule (FR-SEO-11)
-- ------------------------------------------------------------------------------------------------
create function private.events_before_update()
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
  new.created_by := old.created_by;
  new.created_at := old.created_at;

  if v_uid is not null and not v_admin
     and new.host_page_id is distinct from old.host_page_id and new.host_page_id is not null
     and not exists (select 1 from public.pages
                     where id = new.host_page_id and owner_id = v_uid and status = 'approved') then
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

  v_link_change :=
       new.registration_url is distinct from old.registration_url
    or new.registration_mode is distinct from old.registration_mode
    or new.online_url is distinct from old.online_url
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
      new.status := 'pending';                                 -- resubmission
    elsif old.status = 'approved' and new.status = 'approved'
      and ((private.event_is_trusted(old.submitted_by, old.host_page_id) and v_link_change)
           or (not private.event_is_trusted(old.submitted_by, old.host_page_id) and v_sensitive)) then
      new.status := 'pending';                                 -- re-review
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
create trigger events_b_before_update before update on public.events
  for each row execute function private.events_before_update();

-- One audit row per change (FR-ADM-8): status changes, cancellations, owner changes, and edits
-- that published without review (FR-ADM-11, FR-VER-5).
create function private.events_after_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_diff jsonb := private.diff(to_jsonb(old), to_jsonb(new), array['search', 'updated_at']);
  v_admin boolean := private.is_admin();
  v_action text;
begin
  if v_diff -> 'after' = '{}'::jsonb then
    return null;
  end if;
  v_action := case
    when new.status is distinct from old.status then
      case
        when new.status = 'approved' then 'event.approved'
        when new.status = 'rejected' then 'event.rejected'
        when old.status = 'rejected' then 'event.resubmitted'
        when v_admin then 'event.unpublished'
        else 'event.rereview'
      end
    when new.cancelled_at is distinct from old.cancelled_at then 'event.cancelled'
    when new.submitted_by is distinct from old.submitted_by then 'event.owner_changed'
    when auth.uid() is not null and not v_admin and new.status = 'approved' then 'event.edited_unreviewed'
    else 'event.edited'
  end;
  perform private.audit(v_action, 'events', new.id::text, v_diff -> 'before', v_diff -> 'after');
  return null;
end;
$$;
create trigger events_after_update after update on public.events
  for each row execute function private.events_after_update();

-- Topics can't be deleted while events or interests use them (events.topics is an array, no FK).
create function private.topics_before_delete()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.events where topics @> array[old.slug])
     or exists (select 1 from public.profile_private where interests @> array[old.slug]) then
    raise exception 'topic_in_use' using errcode = '23503';
  end if;
  return old;
end;
$$;
create trigger topics_before_delete before delete on public.topics
  for each row execute function private.topics_before_delete();

-- The owner may write the note to admins; only admins write admin_note.
create function private.event_review_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.event_id := old.event_id;
  if auth.uid() is not null and not private.is_admin() and new.admin_note is distinct from old.admin_note then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger event_review_before_update before update on public.event_review
  for each row execute function private.event_review_before_update();

-- ------------------------------------------------------------------------------------------------
-- RLS and grants (threat model §2.4, §3)
-- ------------------------------------------------------------------------------------------------
-- Policies test the row's own columns rather than calling can_edit_event(id): a STABLE function
-- can't see the row being inserted, which would break INSERT ... RETURNING for the submitter.
create policy events_read on public.events for select to anon, authenticated
  using (status = 'approved'
         or submitted_by = (select auth.uid())
         or private.is_page_owner(host_page_id)
         or private.is_admin());
create policy events_insert on public.events for insert to authenticated
  with check (submitted_by = (select auth.uid()));
create policy events_update on public.events for update to authenticated
  using (submitted_by = (select auth.uid()) or private.is_page_owner(host_page_id) or private.is_admin())
  with check (submitted_by = (select auth.uid()) or private.is_page_owner(host_page_id) or private.is_admin());

create policy event_review_read on public.event_review for select to authenticated
  using (private.can_edit_event(event_id));
create policy event_review_update on public.event_review for update to authenticated
  using (private.can_edit_event(event_id)) with check (private.can_edit_event(event_id));

revoke all on public.events, public.event_review from anon, authenticated;
grant select on public.events to anon, authenticated;
-- Content columns only. status, submitted_by, approved_*, auto_approved, cancelled_at, slug and
-- the rest change only through triggers and RPCs (SEC-3).
grant insert (type, subtype, topics, title, summary, description_md, starts_at, ends_at, mode,
              venue_name, address, city, online_url, registration_mode, registration_url, price_lkr,
              capacity, tags, details, cover_path, host_page_id, host_page_suggestion, host_institution_id)
  on public.events to authenticated;
grant update (type, subtype, topics, title, summary, description_md, starts_at, ends_at, mode,
              venue_name, address, city, online_url, registration_mode, registration_url, price_lkr,
              capacity, tags, details, cover_path, host_page_id, host_page_suggestion, host_institution_id)
  on public.events to authenticated;
grant select on public.event_review to authenticated;
grant update (submitter_note, admin_note) on public.event_review to authenticated;

revoke execute on all functions in schema private, public from public;
grant execute on function private.can_edit_event(uuid) to anon, authenticated;
