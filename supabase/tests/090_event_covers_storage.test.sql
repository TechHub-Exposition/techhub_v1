-- Event covers storage: bucket config, RLS policies, path validation, admin delete, upload quota.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (as postgres) ------------------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');

-- Bucket configuration --------------------------------------------------------------------------
select ok(
  exists (
    select 1 from storage.buckets
    where id = 'event-covers'
      and public = true
      and file_size_limit = 2097152
      and allowed_mime_types = array['image/webp']
  ),
  'event-covers bucket exists with public=true, 2 MiB limit, and image/webp MIME type'
);

-- Seed one object owned by Alice for anon/cross-user/admin tests
insert into storage.objects (bucket_id, name, owner, metadata) values
  ('event-covers',
   '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp',
   '10000000-0000-4000-8000-000000000002',
   '{"size": 1024, "mimetype": "image/webp"}'::jsonb);

-- anon ------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;

select is(
  (select count(*) from storage.objects where bucket_id = 'event-covers')::int,
  1,
  'anon can select objects in event-covers'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values ('event-covers', '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp', '10000000-0000-4000-8000-000000000002') $$,
  '42501', null, 'anon cannot insert into event-covers'
);
update storage.objects set metadata = '{"size": 999}'::jsonb where bucket_id = 'event-covers';
select throws_ok(
  $$ delete from storage.objects where bucket_id = 'event-covers' $$,
  '42501', null, 'anon cannot delete from event-covers'
);

reset role;

select is(
  (select (metadata->>'size')::int from storage.objects
   where bucket_id = 'event-covers'
     and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp'),
  1024,
  'anon cannot update event-covers'
);

-- authenticated user A (Alice) ------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, metadata)
     values ('event-covers',
             '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp',
             auth.uid(),
             '{"size": 2048, "mimetype": "image/webp"}'::jsonb) $$,
  'user A can insert own webp cover under their uid folder'
);

select lives_ok(
  $$ update storage.objects
     set metadata = '{"size": 4096, "mimetype": "image/webp"}'::jsonb
     where bucket_id = 'event-covers'
       and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp' $$,
  'user A can update own object'
);

-- Allow direct SQL DELETE in this test transaction (bypasses storage.protect_delete() guard).
select set_config('storage.allow_delete_query', 'true', true);

select lives_ok(
  $$ delete from storage.objects
     where bucket_id = 'event-covers'
       and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp' $$,
  'user A can delete own object'
);
select is(
  (select count(*) from storage.objects
   where bucket_id = 'event-covers'
     and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000002.webp')::int,
  0,
  'user A delete removed own object'
);

-- Blocked paths / cross-user attempts for user A
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values ('event-covers',
             '10000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-000000000003.webp',
             auth.uid()) $$,
  '42501', null, 'user A cannot insert under user B folder'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values ('event-covers',
             '10000000-0000-4000-8000-000000000002/not-a-uuid.webp',
             auth.uid()) $$,
  '42501', null, 'user A cannot insert with non-uuid filename'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner)
     values ('event-covers',
             '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000004.png',
             auth.uid()) $$,
  '42501', null, 'user A cannot insert non-webp extension'
);

-- authenticated user B (Bob) cannot update or delete Alice's object -----------------------------
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;

update storage.objects
set metadata = '{"size": 999}'::jsonb
where bucket_id = 'event-covers'
  and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp';

delete from storage.objects
where bucket_id = 'event-covers'
  and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp';

-- Quota test: Bob can upload 20 objects, 21st raises rate_limited (P0001)
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, metadata)
     select
       'event-covers',
       '10000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-' || lpad(g::text, 12, '0') || '.webp',
       auth.uid(),
       '{"size": 1024, "mimetype": "image/webp"}'::jsonb
     from generate_series(1, 20) as g $$,
  'user can upload up to 20 objects in event-covers'
);

select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, metadata)
     values ('event-covers',
             '10000000-0000-4000-8000-000000000003/00000000-0000-4000-8000-000000000099.webp',
             auth.uid(),
             '{"size": 1024, "mimetype": "image/webp"}'::jsonb) $$,
  'P0001', 'rate_limited', '21st upload in event-covers hits per-user quota (SEC-1)'
);

reset role;

select is(
  (select (metadata->>'size')::int from storage.objects
   where bucket_id = 'event-covers'
     and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp'),
  1024,
  'user B could not update or delete user A object'
);

-- admin moderation delete -----------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok(
  $$ delete from storage.objects
     where bucket_id = 'event-covers'
       and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp' $$,
  'admin can delete an event-covers object for moderation'
);

reset role;

select is(
  (select count(*) from storage.objects
   where bucket_id = 'event-covers'
     and name = '10000000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.webp')::int,
  0,
  'admin delete removed the object'
);

select * from finish();
rollback;
