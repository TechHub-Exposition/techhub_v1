-- Account deletion (FR-LEGAL-3) and orphaned cover cleanup (NFR-COST-3).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('20000000-0000-4000-8000-000000000001', 'alice@test.local', '{"full_name": "Alice"}'),
  ('20000000-0000-4000-8000-000000000002', 'bob@test.local', '{"full_name": "Bob"}'),
  ('20000000-0000-4000-8000-000000000003', 'carol@test.local', '{"full_name": "Carol"}');
update public.profile_private set city = 'colombo', interests = array['web']
  where user_id = '20000000-0000-4000-8000-000000000001';

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, created_by, approved_by, approved_at) values
  ('40000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Alice''s Event', 'An approved event submitted by Alice.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001', now());

-- Alice comments on her own event, Bob replies.
select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
insert into public.comments (event_id, body) values ('40000000-0000-4000-8000-000000000001', 'Looking forward to this!');
reset role;
select set_config('test.c1', (select id::text from public.comments where body = 'Looking forward to this!'), true);

select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
insert into public.reactions (event_id, kind) values ('40000000-0000-4000-8000-000000000001', 'going');
insert into public.institution_requests (name) values ('A New Institute');
reset role;
select set_config('request.jwt.claims', '', true);

-- Carol owns a page: her deletion must be blocked until she transfers it (FR-PAGE-4).
insert into public.pages (handle, name, type, description, status, owner_id, created_by)
values ('carols_page', 'Carol''s Page', 'community', 'A test page owned by Carol.', 'approved',
  '20000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003');

-- ------------------------------------------------------------------------------------------------
-- delete_my_account (FR-LEGAL-3)
-- ------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select throws_ok($$ select public.delete_my_account() $$, '42501', null, 'anon cannot delete an account');
reset role;

select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.delete_my_account() $$, 'P0001', 'owns_page',
  'a page owner cannot delete their account until they transfer ownership');
reset role;

select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.delete_my_account() $$, 'Bob deletes his own account');
reset role;

select is((select count(*) from public.profiles where id = '20000000-0000-4000-8000-000000000002')::int, 0,
  'the profile is gone');
select is((select count(*) from auth.users where id = '20000000-0000-4000-8000-000000000002')::int, 0,
  'the auth.users row is gone');
select is((select count(*) from public.reactions where user_id = '20000000-0000-4000-8000-000000000002')::int, 0,
  'reactions are removed');
select is((select count(*) from public.institution_requests where user_id = '20000000-0000-4000-8000-000000000002')::int, 0,
  'institution requests are removed');
select is((select count(*) from public.audit_log where action = 'account.deleted'
           and target_id = '20000000-0000-4000-8000-000000000002')::int, 1, 'the deletion is audited (FR-ADM-8)');

select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.delete_my_account() $$, 'Alice deletes her own account too, even though she submitted an event');
reset role;

select is((select submitted_by from public.events where id = '40000000-0000-4000-8000-000000000001'), null,
  'the event she submitted is anonymised, not removed (FR-LEGAL-3)');
select is((select created_by from public.events where id = '40000000-0000-4000-8000-000000000001'), null,
  'created_by is anonymised too, now that the FK action is allowed through (bugfix)');
select is((select count(*) from public.events where id = '40000000-0000-4000-8000-000000000001')::int, 1,
  'the event itself still exists');
select is((select count(*) from public.profile_private where user_id = '20000000-0000-4000-8000-000000000001')::int, 0,
  'private profile fields (city, interests) are removed');

select is((select author_display_name from public.list_comments('40000000-0000-4000-8000-000000000001')
           where id = current_setting('test.c1')::uuid),
  'Deleted user', 'a comment by a deleted account shows "Deleted user" (FR-LEGAL-3 acceptance)');
select is((select deleted from public.list_comments('40000000-0000-4000-8000-000000000001')
           where id = current_setting('test.c1')::uuid),
  false, 'the comment itself is not deleted, only anonymised');
select is((select author_handle from public.list_comments('40000000-0000-4000-8000-000000000001')
           where id = current_setting('test.c1')::uuid),
  null, 'no handle is attributed to a deleted account');

-- ------------------------------------------------------------------------------------------------
-- cleanup_orphaned_covers (NFR-COST-3)
-- ------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name) values ('covers', 'covers') on conflict (id) do nothing;
insert into storage.objects (bucket_id, name, created_at) values
  ('covers', 'covers/aaaaaaaa-0000-4000-8000-000000000001/bbbbbbbb-0000-4000-8000-000000000001.webp',
   now() - interval '3 days'),   -- orphaned and old enough: should be deleted
  ('covers', 'covers/aaaaaaaa-0000-4000-8000-000000000002/bbbbbbbb-0000-4000-8000-000000000002.webp',
   now() - interval '1 hour'),   -- orphaned but too recent: kept
  ('covers', 'covers/aaaaaaaa-0000-4000-8000-000000000003/bbbbbbbb-0000-4000-8000-000000000003.webp',
   now() - interval '3 days');   -- old but referenced by an event: kept
update public.events set cover_path =
  'covers/aaaaaaaa-0000-4000-8000-000000000003/bbbbbbbb-0000-4000-8000-000000000003.webp'
  where id = '40000000-0000-4000-8000-000000000001';

select is(private.cleanup_orphaned_covers(), 1, 'exactly one orphaned, stale cover is deleted');
select is((select count(*) from storage.objects where bucket_id = 'covers')::int, 2,
  'the recent orphan and the referenced cover both survive');
select is((select count(*) from public.audit_log where action = 'storage.orphaned_cover_deleted')::int, 1,
  'the deletion is in the job log (NFR-COST-3 acceptance)');
select is(private.cleanup_orphaned_covers(), 0, 'running it again deletes nothing more');

select * from finish();
rollback;
