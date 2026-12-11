-- Page logos storage bucket, RLS policies, MIME/size limits, and per-user upload quota (FR-PAGE-2,
-- #31), mirroring event-covers (20261206000000_event_covers_storage.sql).

-- ------------------------------------------------------------------------------------------------
-- Bucket: page-logos (public read by direct URL, 2 MiB max, image/webp only per FR-PAGE-2)
-- ------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'page-logos',
  'page-logos',
  true,
  2097152,
  array['image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ------------------------------------------------------------------------------------------------
-- Storage RLS policies on storage.objects, same shape as event_covers_*: SELECT scoped to the
-- uploading owner or an admin, no UPDATE (upsert/move/overwrite disabled), DELETE for owner/admin.
-- ------------------------------------------------------------------------------------------------
create policy page_logos_owner_or_admin_select
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'page-logos'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or private.is_admin()
    )
  );

create policy page_logos_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'page-logos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
    and private.is_storage_path('page-logos/' || name)
    and (owner is null or owner = (select auth.uid()))
    and (owner_id is null or owner_id = (select auth.uid())::text)
    and (owner is not null or owner_id is not null)
  );

create policy page_logos_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'page-logos'
    and (
      (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and (owner = (select auth.uid()) or owner_id = (select auth.uid())::text)
      )
      or private.is_admin()
    )
  );

-- ------------------------------------------------------------------------------------------------
-- Per-user upload quota: 10 uploads per user per 24 hours, 25 MiB live byte cap (same numbers as
-- event-covers; logos are rare uploads, so this only ever binds on abuse).
-- ------------------------------------------------------------------------------------------------
create table private.page_logo_upload_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  created_at timestamptz not null default now()
);
alter table private.page_logo_upload_log enable row level security;
create index page_logo_upload_log_user_created_idx
  on private.page_logo_upload_log (user_id, created_at desc);
revoke all on private.page_logo_upload_log from anon, authenticated;

create function private.page_logos_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := coalesce(new.owner, nullif(new.owner_id, '')::uuid);
  v_daily_count int;
  v_bytes bigint;
  v_new_bytes bigint := coalesce((new.metadata->>'size')::bigint, 0);
begin
  if v_uid is null then
    return new;
  end if;

  if private.is_admin() or exists (
    select 1
    from public.user_roles
    where user_id = v_uid
      and role = 'admin'
  ) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('page-logos:' || v_uid::text, 0));

  select count(*)
  into v_daily_count
  from private.page_logo_upload_log
  where user_id = v_uid
    and created_at > now() - interval '1 day';

  if v_daily_count >= 10 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  select coalesce(sum((metadata->>'size')::bigint), 0)
  into v_bytes
  from storage.objects
  where bucket_id = 'page-logos'
    and (owner = v_uid or owner_id = v_uid::text);

  if v_bytes + v_new_bytes > 26214400 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into private.page_logo_upload_log (user_id) values (v_uid);

  return new;
end;
$$;

create trigger page_logos_b_before_insert
  before insert on storage.objects
  for each row
  when (new.bucket_id = 'page-logos')
  execute function private.page_logos_before_insert();

-- ------------------------------------------------------------------------------------------------
-- NFR-COST-3: list_orphaned_covers (20261205130000_account_deletion_and_cover_cleanup.sql) only
-- scanned event-covers; add page-logos so an abandoned/replaced logo also gets cleaned up. The
-- pages.logo_path and page_review.previous_snapshot checks already exist in that function.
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
    and not exists (select 1 from public.event_review er
                    where er.previous_snapshot ->> 'cover_path' = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.page_review pr
                    where pr.previous_snapshot ->> 'logo_path' = o.bucket_id || '/' || o.name
                       or pr.previous_snapshot ->> 'banner_path' = o.bucket_id || '/' || o.name);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Privileges
-- ------------------------------------------------------------------------------------------------
revoke execute on all functions in schema private, public from public;
