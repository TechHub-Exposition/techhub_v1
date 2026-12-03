-- Event covers storage bucket, RLS policies, MIME/size limits, and per-user upload quota (Issue #9, SEC-1).

-- ------------------------------------------------------------------------------------------------
-- Bucket: event-covers (public read, 2 MiB max, image/webp only per FR-SUB-6)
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
-- ------------------------------------------------------------------------------------------------

create policy event_covers_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'event-covers');

create policy event_covers_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'event-covers'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'
    and private.is_storage_path('event-covers/' || name)
    and owner = (select auth.uid())
  );

create policy event_covers_owner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'event-covers'
    and (
      ((storage.foldername(name))[1] = (select auth.uid())::text and owner = (select auth.uid()))
      or private.is_admin()
    )
  )
  with check (
    bucket_id = 'event-covers'
    and (
      ((storage.foldername(name))[1] = (select auth.uid())::text and owner = (select auth.uid()))
      or private.is_admin()
    )
  );

create policy event_covers_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'event-covers'
    and (
      ((storage.foldername(name))[1] = (select auth.uid())::text and owner = (select auth.uid()))
      or private.is_admin()
    )
  );

-- ------------------------------------------------------------------------------------------------
-- Per-user upload quota trigger (SEC-1): max 20 objects or 25 MiB per user in event-covers
-- ------------------------------------------------------------------------------------------------
create function private.event_covers_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count int;
  v_bytes bigint;
  v_new_bytes bigint := coalesce((new.metadata->>'size')::bigint, 0);
begin
  if v_uid is null or private.is_admin() then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('event-covers:' || v_uid::text, 0));

  select count(*), coalesce(sum((metadata->>'size')::bigint), 0)
  into v_count, v_bytes
  from storage.objects
  where bucket_id = 'event-covers'
    and owner = v_uid;

  if v_count >= 20 or v_bytes + v_new_bytes > 26214400 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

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
