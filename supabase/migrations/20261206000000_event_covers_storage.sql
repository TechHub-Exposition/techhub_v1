-- Event covers storage bucket, RLS policies, MIME/size limits, and per-user upload quota (Issue #9, SEC-1).

-- ------------------------------------------------------------------------------------------------
-- Bucket: event-covers (public read by direct URL, 2 MiB max, image/webp only per FR-SUB-6)
-- ------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-covers',
  'event-covers',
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
-- Storage RLS policies on storage.objects (RLS is already enabled by default; owned by supabase_storage_admin)
-- SELECT is scoped to authenticated owner or admin only: anon/public directory listing is blocked (threat model §2.5, I),
-- while owner and admin DELETE statements can match target rows under PostgreSQL RLS.
-- No UPDATE policy: upsert/move/overwrite are disabled (threat model §2.5, E).
-- ------------------------------------------------------------------------------------------------
create policy event_covers_owner_or_admin_select
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'event-covers'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or private.is_admin()
    )
  );

create policy event_covers_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'event-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
    and private.is_storage_path('event-covers/' || name)
    and (owner is null or owner = (select auth.uid()))
    and (owner_id is null or owner_id = (select auth.uid())::text)
    and (owner is not null or owner_id is not null)
  );

create policy event_covers_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'event-covers'
    and (
      (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and (owner = (select auth.uid()) or owner_id = (select auth.uid())::text)
      )
      or private.is_admin()
    )
  );

-- ------------------------------------------------------------------------------------------------
-- Per-user upload quota (SEC-1, threat model §2.5, D):
--   * 10 uploads per user per 24 hours (tracked in private.event_cover_upload_log so deletes do not reset it)
--   * 25 MiB live byte cap per user in event-covers (10 uploads x 2 MiB = 20 MiB, so it only binds across days)
--   * Uses new.owner / new.owner_id because Storage API inserts rows as service_role (auth.uid() is null).
-- ------------------------------------------------------------------------------------------------
create table private.event_cover_upload_log (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  created_at timestamptz not null default now()
);
alter table private.event_cover_upload_log enable row level security;
create index event_cover_upload_log_user_created_idx
  on private.event_cover_upload_log (user_id, created_at desc);
revoke all on private.event_cover_upload_log from anon, authenticated;

create function private.event_covers_before_insert()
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

  perform pg_advisory_xact_lock(hashtextextended('event-covers:' || v_uid::text, 0));

  select count(*)
  into v_daily_count
  from private.event_cover_upload_log
  where user_id = v_uid
    and created_at > now() - interval '1 day';

  if v_daily_count >= 10 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  select coalesce(sum((metadata->>'size')::bigint), 0)
  into v_bytes
  from storage.objects
  where bucket_id = 'event-covers'
    and (owner = v_uid or owner_id = v_uid::text);

  if v_bytes + v_new_bytes > 26214400 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into private.event_cover_upload_log (user_id) values (v_uid);

  return new;
end;
$$;

create trigger event_covers_b_before_insert
  before insert on storage.objects
  for each row
  when (new.bucket_id = 'event-covers')
  execute function private.event_covers_before_insert();

-- ------------------------------------------------------------------------------------------------
-- Privileges
-- ------------------------------------------------------------------------------------------------
revoke execute on all functions in schema private, public from public;
