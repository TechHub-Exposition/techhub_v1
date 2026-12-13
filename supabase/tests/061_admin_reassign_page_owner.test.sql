-- Admin reassigns a page owner (FR-PAGE-12): admin only, reason required, the named owner is
-- replaced (not the oldest), the page never loses its last owner, every change is audited.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('11000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('11000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('11000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}'),
  ('11000000-0000-4000-8000-000000000004', 'dave@test.local', '{"full_name": "Dave"}'),
  ('11000000-0000-4000-8000-000000000005', 'erin@test.local', '{"full_name": "Erin"}');
insert into public.user_roles (user_id, role) values ('11000000-0000-4000-8000-000000000001', 'admin');

-- Club page: Alice created it (oldest owner), Bob is a second owner, Dave is a page admin.
insert into public.pages (id, handle, name, type, description, status, created_by, approved_at) values
  ('21000000-0000-4000-8000-000000000001', 'reassign_club', 'Reassign Club', 'university_club',
   'Club page for owner reassignment.', 'approved', '11000000-0000-4000-8000-000000000002', now()),
  ('21000000-0000-4000-8000-000000000002', 'solo_club', 'Solo Club', 'university_club',
   'Club page with a single owner.', 'approved', '11000000-0000-4000-8000-000000000003', now());
insert into public.page_members (page_id, user_id, role, added_by) values
  ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000003', 'owner',
   '11000000-0000-4000-8000-000000000002'),
  ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000004', 'admin',
   '11000000-0000-4000-8000-000000000002');
update public.pages set verified = true, reconfirm_verification = false
where id = '21000000-0000-4000-8000-000000000001';
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  host_page_id, submitted_by, approved_at) values
  ('31000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Bob Club Event', 'Event Bob posted on the club page.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000003', now());

-- A page owner is not a site admin.
select set_config('request.jwt.claims', '{"sub": "11000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.admin_reassign_page_owner('21000000-0000-4000-8000-000000000001',
                      '11000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000002', 'mine now') $$,
  '42501', 'forbidden', 'a page owner who is not a site admin cannot reassign owners');
reset role;

select set_config('request.jwt.claims', '{"sub": "11000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.admin_reassign_page_owner('21000000-0000-4000-8000-000000000001',
                      '11000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000004', '  ') $$,
  '22023', 'reason_required', 'a reason is required');
select throws_ok($$ select public.admin_reassign_page_owner('21000000-0000-4000-8000-000000000001',
                      '11000000-0000-4000-8000-000000000004', '11000000-0000-4000-8000-000000000005', 'Club email') $$,
  '22023', 'not_owner', 'the user being replaced must be an owner');
select throws_ok($$ select public.admin_reassign_page_owner('21000000-0000-4000-8000-000000000001',
                      '11000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-0000000000ff', 'Club email') $$,
  'P0002', 'not_found', 'the new owner must be an active profile');
select throws_ok($$ select public.admin_reassign_page_owner('21000000-0000-4000-8000-000000000001',
                      '11000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000002', 'Club email') $$,
  '22023', 'invalid_recipient', 'the new owner cannot already be an owner');
select throws_ok($$ select public.admin_reassign_page_owner('21000000-0000-4000-8000-0000000000ff',
                      '11000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000004', 'Club email') $$,
  'P0002', 'not_found', 'unknown page');

-- Replace Bob (not the oldest owner) with Dave, who is a page admin today.
select lives_ok($$ select public.admin_reassign_page_owner('21000000-0000-4000-8000-000000000001',
                     '11000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000004',
                     'Request from the club''s official email; Bob graduated') $$,
  'an admin reassigns a named owner with a reason');
reset role;

select results_eq(
  $$ select user_id, role from public.page_members
     where page_id = '21000000-0000-4000-8000-000000000001' order by user_id $$,
  $$ values ('11000000-0000-4000-8000-000000000002'::uuid, 'owner'::text),
            ('11000000-0000-4000-8000-000000000004'::uuid, 'owner'::text) $$,
  'Bob is removed, Dave is promoted to owner, Alice (the oldest owner) is untouched');
select is((select submitted_by from public.events where id = '31000000-0000-4000-8000-000000000001'),
  '11000000-0000-4000-8000-000000000004'::uuid, 'the page''s events Bob submitted move to Dave');
select ok((select not verified and reconfirm_verification from public.pages
           where id = '21000000-0000-4000-8000-000000000001'),
  'verification is cleared and the page goes to the re-confirm queue (FR-VER-4)');
select is((select reason from public.audit_log where action = 'transfer.assisted'
           and after ->> 'target_id' = '21000000-0000-4000-8000-000000000001'),
  'Request from the club''s official email; Bob graduated', 'the reassignment is audited with its reason');
select is((select reason from public.audit_log where action = 'page.owner_changed'
           and target_id = '21000000-0000-4000-8000-000000000001'),
  'Request from the club''s official email; Bob graduated', 'the owner change carries the reason too');

-- Bob sees what happened and why.
select set_config('request.jwt.claims', '{"sub": "11000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is((select reason from public.ownership_transfers where assisted and target_id = '21000000-0000-4000-8000-000000000001'),
  'Request from the club''s official email; Bob graduated', 'the replaced owner sees the reason');
reset role;

-- A single-owner page always keeps exactly one owner.
select set_config('request.jwt.claims', '{"sub": "11000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.admin_reassign_page_owner('21000000-0000-4000-8000-000000000002',
                     '11000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000005', 'Society email request') $$,
  'reassigning the only owner works');
reset role;
select results_eq(
  $$ select user_id, role from public.page_members where page_id = '21000000-0000-4000-8000-000000000002' $$,
  $$ values ('11000000-0000-4000-8000-000000000005'::uuid, 'owner'::text) $$,
  'the page has exactly one owner, the new one');

select * from finish();
rollback;
