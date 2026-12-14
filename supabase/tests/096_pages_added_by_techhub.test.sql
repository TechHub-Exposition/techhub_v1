-- FR-PAGE-6, OI-8: pages.added_by_techhub marks a seeded page Techhub runs. Visitors can read it,
-- no API role can set or clear it, and handing the page to the organiser clears it.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('12000000-0000-4000-8000-000000000001', 'seed-admin@test.local', '{"full_name": "Seed Admin"}'),
  ('12000000-0000-4000-8000-000000000002', 'organiser@test.local', '{"full_name": "Club Lead"}');
insert into public.user_roles (user_id, role) values ('12000000-0000-4000-8000-000000000001', 'admin');

-- As the seed importer does: approved page created by the admin, flagged, with one event.
insert into public.pages (id, handle, name, type, description, status, created_by, approved_by,
  approved_at, added_by_techhub) values
  ('22000000-0000-4000-8000-000000000001', 'seeded_club', 'Seeded Club', 'university_club',
   'Seeded Club', 'approved', '12000000-0000-4000-8000-000000000001',
   '12000000-0000-4000-8000-000000000001', now(), true);
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  host_page_id, submitted_by, approved_at) values
  ('32000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Seeded Meetup', 'Event Techhub added.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '22000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000001', now());

select ok(has_column_privilege('anon', 'public.pages', 'added_by_techhub', 'select'),
  'visitors can read added_by_techhub');
select ok(not has_column_privilege('authenticated', 'public.pages', 'added_by_techhub', 'update'),
  'signed-in users cannot update added_by_techhub');
select ok(not has_column_privilege('authenticated', 'public.pages', 'added_by_techhub', 'insert'),
  'signed-in users cannot set added_by_techhub on a new page');
select ok(not has_column_privilege('anon', 'public.pages', 'added_by_techhub', 'update'),
  'visitors cannot update added_by_techhub');

set local role anon;
select is((select added_by_techhub from public.pages where id = '22000000-0000-4000-8000-000000000001'),
  true, 'a visitor sees the seeded page flagged');
reset role;

-- The page owner (the Techhub admin account) cannot clear it through the API either.
select set_config('request.jwt.claims', '{"sub": "12000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ update public.pages set added_by_techhub = false
                    where id = '22000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'not even the owning admin can clear the flag through the API');

-- Hand the page to the organiser.
select lives_ok($$ select public.admin_reassign_page_owner('22000000-0000-4000-8000-000000000001',
                     '12000000-0000-4000-8000-000000000001', '12000000-0000-4000-8000-000000000002',
                     'Claim verified via the club''s official page') $$,
  'an admin hands the seeded page to the organiser');
reset role;

select is((select added_by_techhub from public.pages where id = '22000000-0000-4000-8000-000000000001'),
  false, 'handing the page over clears added_by_techhub');
select is((select submitted_by from public.events where id = '32000000-0000-4000-8000-000000000001'),
  '12000000-0000-4000-8000-000000000002'::uuid, 'the seeded event moves to the organiser with the page');

-- A page its organiser creates is not flagged.
insert into public.pages (id, handle, name, type, description, status, created_by, approved_at) values
  ('22000000-0000-4000-8000-000000000002', 'own_club', 'Own Club', 'university_club',
   'Created by its organiser.', 'approved', '12000000-0000-4000-8000-000000000002', now());
select is((select added_by_techhub from public.pages where id = '22000000-0000-4000-8000-000000000002'),
  false, 'pages default to not added by Techhub');

select * from finish();
rollback;
