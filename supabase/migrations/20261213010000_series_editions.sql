-- FR-SER-3, FR-SER-4, DR-29 (SRS v0.8.7): past-edition stories of an event series page
-- (pages.type = 'event_series'), e.g. HackX 2025, 2024, 2023. Page members (owner or admin) add,
-- edit and remove them; admins review new entries and link changes unless the page is verified.

create table public.series_editions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.pages (id) on delete cascade,
  year smallint not null check (year between 1990 and 2100),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  held_on date,
  cover_path text check (private.is_storage_path(cover_path)),
  story text check (char_length(story) <= 1500),
  -- Up to 4 {label, value} pairs; per-item lengths are checked in the BEFORE trigger.
  stats jsonb not null default '[]'::jsonb
    check (jsonb_typeof(stats) = 'array' and jsonb_array_length(stats) <= 4),
  highlight text check (char_length(highlight) <= 120),
  photo_album_url text check (private.is_https_url(photo_album_url, 500)),
  recap_url text check (private.is_https_url(recap_url, 500)),
  event_id uuid references public.events (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (page_id, year)
);

alter table public.series_editions enable row level security;
create index series_editions_page_idx on public.series_editions (page_id, year desc);
create index series_editions_pending_idx on public.series_editions (created_at) where status = 'pending';
create index series_editions_event_idx on public.series_editions (event_id) where event_id is not null;

-- ------------------------------------------------------------------------------------------------
-- RLS: public sees approved entries of approved pages; page members and admins see everything.
-- ------------------------------------------------------------------------------------------------
create policy series_editions_read on public.series_editions for select to anon, authenticated
  using (
    (status = 'approved'
     and exists (select 1 from public.pages p where p.id = page_id and p.status = 'approved'))
    or private.is_page_member(page_id)
    or private.is_admin());

create policy series_editions_insert on public.series_editions for insert to authenticated
  with check (private.is_page_member(page_id) or private.is_admin());

create policy series_editions_update on public.series_editions for update to authenticated
  using (private.is_page_member(page_id) or private.is_admin())
  with check (private.is_page_member(page_id) or private.is_admin());

create policy series_editions_delete on public.series_editions for delete to authenticated
  using (private.is_page_member(page_id) or private.is_admin());

-- Column grants: status, reviewed_at and created_by are never client-writable (AGENTS rule 6);
-- created_by is not readable by the API (who added a story is not public).
grant select (id, page_id, year, title, held_on, cover_path, story, stats, highlight, photo_album_url,
              recap_url, event_id, status, created_at, updated_at)
  on public.series_editions to anon, authenticated;
grant insert (page_id, year, title, held_on, cover_path, story, stats, highlight, photo_album_url,
              recap_url, event_id)
  on public.series_editions to authenticated;
grant update (year, title, held_on, cover_path, story, stats, highlight, photo_album_url, recap_url, event_id)
  on public.series_editions to authenticated;
grant delete on public.series_editions to authenticated;

-- ------------------------------------------------------------------------------------------------
-- Triggers
-- ------------------------------------------------------------------------------------------------
create function private.series_editions_validate(p_row public.series_editions)
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_item jsonb;
begin
  if not exists (select 1 from public.pages where id = p_row.page_id and type = 'event_series') then
    raise exception 'not_event_series' using errcode = '23514';
  end if;
  for v_item in select * from jsonb_array_elements(p_row.stats) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'label') <> 'string' or jsonb_typeof(v_item -> 'value') <> 'string'
       or char_length(btrim(v_item ->> 'label')) not between 1 and 20
       or char_length(btrim(v_item ->> 'value')) not between 1 and 12 then
      raise exception 'invalid_stat' using errcode = '23514';
    end if;
  end loop;
  -- An entry may link to a past event of the same page.
  if p_row.event_id is not null and not exists (
       select 1 from public.events e where e.id = p_row.event_id and e.host_page_id = p_row.page_id) then
    raise exception 'event_not_on_page' using errcode = '23514';
  end if;
end;
$$;

create function private.series_page_verified(p_page_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.pages where id = p_page_id and verified and status = 'approved');
$$;

create function private.series_editions_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.series_editions_validate(new);
  if (select count(*) from public.series_editions where page_id = new.page_id) >= 30 then
    raise exception 'too_many_editions' using errcode = '23514';
  end if;
  new.created_by := (select auth.uid());
  new.created_at := now();
  new.updated_at := now();
  new.reviewed_at := null;
  -- FR-SER-4: new entries wait for review unless the page is verified. Admins publish directly.
  new.status := case
    when private.is_admin() or private.series_page_verified(new.page_id) then 'approved'
    else 'pending' end;
  return new;
end;
$$;

create trigger series_editions_before_insert before insert on public.series_editions
  for each row execute function private.series_editions_before_insert();

create function private.series_editions_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_links_changed boolean := new.photo_album_url is distinct from old.photo_album_url
                             or new.recap_url is distinct from old.recap_url;
  v_cover_changed boolean := new.cover_path is distinct from old.cover_path;
begin
  if new.page_id <> old.page_id then
    raise exception 'page_id_immutable' using errcode = '23514';
  end if;
  perform private.series_editions_validate(new);
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.updated_at := now();
  -- Status moves only through review_series_edition() (which sets techhub.series_review) or the
  -- re-review rules below; a direct admin UPDATE keeps the current status.
  if coalesce(pg_catalog.current_setting('techhub.series_review', true), '') = 'on' then
    return new;
  end if;
  new.status := old.status;
  new.reviewed_at := old.reviewed_at;
  if not private.is_admin() then
    if old.status = 'rejected' then
      new.status := 'pending';
    elsif v_links_changed then
      new.status := 'pending';                       -- links always re-review (FR-VER-3)
    elsif v_cover_changed and not private.series_page_verified(new.page_id) then
      new.status := 'pending';
    end if;
  end if;
  return new;
end;
$$;

create trigger series_editions_before_update before update on public.series_editions
  for each row execute function private.series_editions_before_update();

-- FR-SER-4: text and stat edits publish immediately and are written to audit_log.
create function private.series_editions_after_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_diff jsonb;
begin
  if tg_op = 'UPDATE' then
    v_diff := private.diff(to_jsonb(old), to_jsonb(new), array['updated_at']);
    if v_diff -> 'after' <> '{}'::jsonb then
      perform private.audit('series_edition.update', 'series_editions', new.id::text,
                            v_diff -> 'before', v_diff -> 'after');
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    perform private.audit('series_edition.delete', 'series_editions', old.id::text, to_jsonb(old), null);
    return old;
  end if;
  perform private.audit('series_edition.insert', 'series_editions', new.id::text, null, to_jsonb(new));
  return new;
end;
$$;

create trigger series_editions_after_change after insert or update or delete on public.series_editions
  for each row execute function private.series_editions_after_change();

-- ------------------------------------------------------------------------------------------------
-- Admin review (FR-SER-4): approve or reject a pending entry.
-- ------------------------------------------------------------------------------------------------
create function public.review_series_edition(p_id uuid, p_approve boolean, p_reason text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_reason is not null and char_length(p_reason) > 500 then
    raise exception 'reason_too_long' using errcode = '22001';
  end if;
  perform pg_catalog.set_config('techhub.series_review', 'on', true);
  perform pg_catalog.set_config('techhub.audit_reason', coalesce(p_reason, ''), true);
  update public.series_editions
     set status = case when p_approve then 'approved' else 'rejected' end, reviewed_at = now()
   where id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform pg_catalog.set_config('techhub.series_review', '', true);
  perform pg_catalog.set_config('techhub.audit_reason', '', true);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Cover cleanup must not delete series covers (latest definition: 20261209000000_page_logos_storage).
-- ------------------------------------------------------------------------------------------------
create or replace function private.list_orphaned_covers(p_max_age interval default '48 hours')
returns table (bucket_id text, name text, bucket_total bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_allowed_buckets text[] := array['event-covers', 'page-logos'];
begin
  return query
  select o.bucket_id, o.name,
         -- For the script's safety cap: storage_cleanup has no grant on storage.objects, so it
         -- can't count a bucket itself.
         (select count(*) from storage.objects t where t.bucket_id = o.bucket_id)
  from storage.objects o
  where o.bucket_id = any(v_allowed_buckets)
    and o.created_at < now() - p_max_age
    and not exists (select 1 from public.events e
                    where e.cover_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.articles a
                    where a.cover_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.pages pg
                    where pg.logo_path = o.bucket_id || '/' || o.name
                       or pg.banner_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.event_orgs eo
                    where eo.logo_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.event_people ep
                    where ep.photo_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.series_editions se
                    where se.cover_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.event_review er
                    where er.previous_snapshot ->> 'cover_path' = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.page_review pr
                    where pr.previous_snapshot ->> 'logo_path' = o.bucket_id || '/' || o.name
                       or pr.previous_snapshot ->> 'banner_path' = o.bucket_id || '/' || o.name);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Privileges: new functions are callable only where intended.
-- ------------------------------------------------------------------------------------------------
revoke execute on function
  private.series_editions_validate(public.series_editions),
  private.series_page_verified(uuid),
  private.series_editions_before_insert(),
  private.series_editions_before_update(),
  private.series_editions_after_change(),
  public.review_series_edition(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.review_series_edition(uuid, boolean, text) to authenticated;
