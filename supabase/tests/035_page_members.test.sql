-- FR-PAGE-7 (#46): Page admins and roles.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}'),
  ('10000000-0000-4000-8000-000000000004', 'carol@test.local', '{"full_name": "Carol"}');
update public.profiles set handle = 'alice_pm' where id = '10000000-0000-4000-8000-000000000002';
update public.profiles set handle = 'bob_pm' where id = '10000000-0000-4000-8000-000000000003';
update public.profiles set handle = 'carol_pm' where id = '10000000-0000-4000-8000-000000000004';

insert into public.pages (id, handle, name, type, description, status, created_by, approved_at) values
  ('20000000-0000-4000-8000-000000000001', 'pm_club', 'PM Club', 'university_club', 'Club for member tests.',
   'approved', '10000000-0000-4000-8000-000000000002', now());

-- Owner (alice) adds bob as admin by @handle.
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok($$ select public.add_page_member('20000000-0000-4000-8000-000000000001', '@bob_pm', 'admin') $$,
  'owner adds admin by @handle');
select throws_ok($$ select public.remove_page_member('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002') $$,
  'P0001', 'last_owner', 'removing the last owner fails (FR-PAGE-7)');
reset role;

select is((select count(*) from public.audit_log where action = 'page.member_added' and target_id = '20000000-0000-4000-8000-000000000001')::int,
  1, 'membership addition is written to audit_log');

-- Admin (bob) cannot insert into page_members, add members, or start transfer,
-- but CAN post an event on the page.
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;

select throws_ok($$ insert into public.page_members (page_id, user_id, role)
                    values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 'admin') $$,
  '42501', null, 'page admin cannot insert into page_members via REST');
select throws_ok($$ select public.add_page_member('20000000-0000-4000-8000-000000000001', 'carol_pm', 'admin') $$,
  '42501', 'forbidden', 'page admin cannot call add_page_member');
select throws_ok($$ select public.start_transfer('page', '20000000-0000-4000-8000-000000000001', 'carol_pm') $$,
  '42501', 'forbidden', 'page admin cannot start page transfer');
select lives_ok($$ insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id)
                   values ('meetups', '{web}', 'Admin Hosted Meetup', 'Hosted by page admin on approved page.',
                           now() + interval '5 days', now() + interval '5 days 2 hours', 'online', 'none', '20000000-0000-4000-8000-000000000001') $$,
  'page admin can post an event for the page');
reset role;

-- Owner adds a second owner (carol), then removes alice cleanly.
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.add_page_member('20000000-0000-4000-8000-000000000001', 'carol_pm', 'owner') $$,
  'owner adds a second owner');
select lives_ok($$ select public.remove_page_member('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002') $$,
  'owner can leave once a second owner exists');
reset role;

select is((select count(*) from public.audit_log where action = 'page.member_removed' and target_id = '20000000-0000-4000-8000-000000000001')::int,
  1, 'membership removal is written to audit_log');

select * from finish();
rollback;
