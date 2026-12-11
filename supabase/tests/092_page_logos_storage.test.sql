-- Page logos storage: bucket config, RLS policies, path validation, admin delete, upload quota.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Allow direct SQL DELETE in this test transaction (bypasses storage.protect_delete() guard).
select set_config('storage.allow_delete_query', 'true', true);

-- Fixtures (as postgres) ------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}'),
  ('10000000-0000-4000-8000-000000000004', 'charlie@test.local', '{"full_name": "Charlie"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');

-- Bucket & upload log configuration -------------------------------------------------------------
select ok(
  exists (
    select 1 from storage.buckets
    where id = 'page-logos'
      and public = true
      and file_size_limit = 2097152
      and allowed_mime_types = array['image/webp']
  ),
  'page-logos bucket exists with public=true, 2 MiB limit, and image/webp MIME type'
);

select ok(
  (
    select c.relrowsecurity
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private' and c.relname = 'page_logo_upload_log'
  ),
  'private.page_logo_upload_log has RLS enabled'
);

-- Seed one object owned by Alice and one owned by Bob for anon/cross-user/admin tests
-- (Note: seeding Alice's object logs 1 upload in private.page_logo_upload_log for Alice.)
insert into storage.objects (bucket_id, name, owner, metadata) values
  ('page-logos',
   '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp',
   '10000000-0000-4000-8000-000000000002',
   '{"size": 1024, "mimetype": "image/webp"}'::jsonb),
  ('page-logos',
   '10000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-000000000001.webp',
   '10000000-0000-4000-8000-000000000003',
   '{"size": 1024, "mimetype": "image/webp"}'::jsonb);

-- anon ------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;

select is(
  (select count(*) from storage.objects where bucket_id = 'page-logos')::int,
  0,
  'anon sees 0 rows in storage.objects (directory listing blocked)'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values ('page-logos', '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp', '10000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'anon cannot insert into page-logos'
);
update storage.objects set metadata = '{"size": 999}'::jsonb where bucket_id = 'page-logos';
delete from storage.objects where bucket_id = 'page-logos';
select throws_ok(
  $$ select * from private.page_logo_upload_log $$,
  '42501', null, 'anon cannot read private.page_logo_upload_log'
);

reset role;

select is(
  (select (metadata->>'size')::int from storage.objects
   where bucket_id = 'page-logos'
     and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp'),
  1024,
  'anon cannot update page-logos'
);
select is(
  (select count(*) from storage.objects where bucket_id = 'page-logos')::int,
  2,
  'anon cannot delete from page-logos'
);

-- authenticated user A (Alice) ------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;

select throws_ok(
  $$ select * from private.page_logo_upload_log $$,
  '42501', null, 'authenticated cannot read private.page_logo_upload_log'
);

select is(
  (select count(*) from storage.objects where bucket_id = 'page-logos')::int,
  1,
  'authenticated user A sees only own objects in page-logos'
);
select is(
  (select count(*) from storage.objects
   where bucket_id = 'page-logos'
     and name like '10000000-0000-4000-8000-000000000003/%')::int,
  0,
  'authenticated user A sees 0 rows for user B objects'
);

-- Upload #2 for Alice (1 seeded + 1 here = 2 total in upload log)
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, metadata)
     values ('page-logos',
             '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp',
             auth.uid(),
             '{"size": 2048, "mimetype": "image/webp"}'::jsonb) $$,
  'user A can insert own webp cover under their uid folder'
);

-- UPDATE is disabled even for the owner (threat model §2.5, E)
update storage.objects
set metadata = '{"size": 4096, "mimetype": "image/webp"}'::jsonb
where bucket_id = 'page-logos'
  and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp';

reset role;

select is(
  (select (metadata->>'size')::int from storage.objects
   where bucket_id = 'page-logos'
     and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp'),
  2048,
  'user A cannot update own object (overwrite/upsert disabled)'
);

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ delete from storage.objects
     where bucket_id = 'page-logos'
       and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp' $$,
  'user A can delete own object'
);
select is(
  (select count(*) from storage.objects
   where bucket_id = 'page-logos'
     and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp')::int,
  0,
  'user A delete removed own object'
);

-- Blocked paths / cross-user attempts for user A
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values ('page-logos',
             '10000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-000000000003.webp',
             auth.uid()) $$,
  '42501', null, 'user A cannot insert under user B folder'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values ('page-logos',
             '10000000-0000-4000-8000-000000000002/not-a-uuid.webp',
             auth.uid()) $$,
  '42501', null, 'user A cannot insert with non-uuid filename'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values ('page-logos',
             '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000004.png',
             auth.uid()) $$,
  '42501', null, 'user A cannot insert non-webp extension'
);

-- Daily quota test for user A: 2 uploads logged above + 8 more (10..17) = 10 total;
-- deleting some does not reset the 10/day cap.
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, metadata)
     select
       'page-logos',
       '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-' || lpad(g::text, 12, '0') || '.webp',
       auth.uid(),
       '{"size": 1024, "mimetype": "image/webp"}'::jsonb
     from generate_series(10, 17) as g $$,
  'user A can upload up to 10 objects in 24h'
);

delete from storage.objects
where bucket_id = 'page-logos'
  and name in (
    '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000010.webp',
    '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000011.webp'
  );

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, metadata)
     values ('page-logos',
             '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000099.webp',
             auth.uid(),
             '{"size": 1024, "mimetype": "image/webp"}'::jsonb) $$,
  'P0001', 'rate_limited', '11th upload within 24h fails even after deletes (threat model §2.5, D)'
);

-- service_role Storage API insert quota test (auth.uid() is null, uses new.owner) -----------------
reset role;
select set_config('request.jwt.claims', '{"role": "service_role"}', true);
set local role service_role;

select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, metadata)
     select
       'page-logos',
       '10000000-0000-4000-8000-000000000004/00000000-0000-4000-8000-' || lpad(g::text, 12, '0') || '.webp',
       '10000000-0000-4000-8000-000000000004',
       '{"size": 1024, "mimetype": "image/webp"}'::jsonb
     from generate_series(1, 10) as g $$,
  'service_role Storage API inserts count toward user daily quota via new.owner'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, metadata)
     values ('page-logos',
             '10000000-0000-4000-8000-000000000004/00000000-0000-4000-8000-000000000099.webp',
             '10000000-0000-4000-8000-000000000004',
             '{"size": 1024, "mimetype": "image/webp"}'::jsonb) $$,
  'P0001', 'rate_limited', '11th service_role insert for same owner raises rate_limited'
);

-- authenticated user B (Bob) cannot update or delete Alice's seeded object ----------------------
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;

update storage.objects
set metadata = '{"size": 999}'::jsonb
where bucket_id = 'page-logos'
  and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp';

delete from storage.objects
where bucket_id = 'page-logos'
  and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp';

reset role;

select is(
  (select (metadata->>'size')::int from storage.objects
   where bucket_id = 'page-logos'
     and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp'),
  1024,
  'user B could not update or delete user A object'
);

-- admin moderation delete -----------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ delete from storage.objects
     where bucket_id = 'page-logos'
       and name = '10000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-000000000001.webp' $$,
  'admin can delete user B page-logos object for moderation'
);

reset role;

select is(
  (select count(*) from storage.objects
   where bucket_id = 'page-logos'
     and name = '10000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-000000000001.webp')::int,
  0,
  'admin delete removed user B object'
);

-- list_orphaned_covers (NFR-COST-3): page-logos is now in the allowlist too ---------------------
select set_config('request.jwt.claims', '', true);  -- auth.uid() null: pages_before_insert leaves owner_id as given

insert into public.pages (handle, name, type, description, owner_id, logo_path) values
  ('alices_page', 'Alice''s Page', 'community', 'A page owned by Alice, with a current logo.',
   '10000000-0000-4000-8000-000000000002',
   'page-logos/aaaaaaaa-0000-4000-8000-000000000013/bbbbbbbb-0000-4000-8000-000000000013.webp');

insert into storage.objects (bucket_id, name, created_at) values
  ('page-logos', 'aaaaaaaa-0000-4000-8000-000000000011/bbbbbbbb-0000-4000-8000-000000000011.webp',
   now() - interval '3 days'),   -- orphaned and old enough: should be listed
  ('page-logos', 'aaaaaaaa-0000-4000-8000-000000000012/bbbbbbbb-0000-4000-8000-000000000012.webp',
   now() - interval '1 hour'),   -- orphaned but too recent: not listed
  ('page-logos', 'aaaaaaaa-0000-4000-8000-000000000013/bbbbbbbb-0000-4000-8000-000000000013.webp',
   now() - interval '3 days');   -- old, but it's a page's current logo: not listed

select is(
  (select count(*) from private.list_orphaned_covers() where bucket_id = 'page-logos')::int,
  1,
  'exactly one orphaned, stale page-logos object is listed'
);
select is(
  (select name from private.list_orphaned_covers() where bucket_id = 'page-logos'),
  'aaaaaaaa-0000-4000-8000-000000000011/bbbbbbbb-0000-4000-8000-000000000011.webp',
  'the listed page-logos object is the one that is actually orphaned and old enough'
);

select * from finish();
rollback;