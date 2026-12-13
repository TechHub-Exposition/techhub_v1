-- EventMovedOnline (FR-SEO-11): events.previous_mode is set by the update trigger when an approved
-- event moves from in_person/hybrid to online, and cleared when it moves back.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (as postgres: no JWT, so triggers trust the values) --------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('12000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}');
-- FR-ORG-3: users submit only under a page they manage.
insert into public.pages (id, handle, name, type, description, status, created_by, approved_at) values
  ('22000000-0000-4000-8000-000000000001', 'bob_mode_page', 'Bob Mode Page', 'community', 'Bob''s page.',
   'approved', '12000000-0000-4000-8000-000000000003', now());

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, venue_name, city,
  registration_mode, status, submitted_by, created_by, approved_at) values
  ('32000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Approved In Person Meetup',
   'An approved in-person meetup that will move online.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'in_person', 'Hall A', 'colombo', 'none', 'approved',
   '12000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000003', now()),
  ('32000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Approved Hybrid Meetup',
   'An approved hybrid meetup that will move online.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'hybrid', 'Hall B', 'colombo', 'none', 'approved',
   '12000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000003', now()),
  ('32000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Pending In Person Meetup',
   'A pending in-person meetup that is edited to online.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'in_person', 'Hall C', 'colombo', 'none', 'pending',
   '12000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000003', null);

select col_is_null('public', 'events', 'previous_mode', 'previous_mode is optional');
select ok(has_column_privilege('anon', 'public.events', 'previous_mode', 'SELECT'),
  'anon can read previous_mode (public event data)');
select ok(not has_column_privilege('authenticated', 'public.events', 'previous_mode', 'UPDATE'),
  'users cannot write previous_mode (trigger only)');
select ok(not has_column_privilege('authenticated', 'public.events', 'previous_mode', 'INSERT'),
  'users cannot insert previous_mode');

select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000001'), null,
  'previous_mode starts null');

-- A non-mode edit leaves it alone.
update public.events set title = 'Approved In Person Meetup Renamed'
  where id = '32000000-0000-4000-8000-000000000001';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000001'), null,
  'a non-mode edit does not set previous_mode');

-- Approved in_person -> online.
update public.events set mode = 'online', venue_name = null, city = null
  where id = '32000000-0000-4000-8000-000000000001';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000001'), 'in_person',
  'approved in_person -> online stores previous_mode = in_person');

-- Another edit while online keeps it.
update public.events set summary = 'An approved meetup that moved online and was reworded.'
  where id = '32000000-0000-4000-8000-000000000001';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000001'), 'in_person',
  'a non-mode edit keeps previous_mode');

-- Back to in_person clears it.
update public.events set mode = 'in_person', venue_name = 'Hall A', city = 'colombo'
  where id = '32000000-0000-4000-8000-000000000001';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000001'), null,
  'moving back to in_person clears previous_mode');

-- Approved hybrid -> online.
update public.events set mode = 'online', venue_name = null, city = null
  where id = '32000000-0000-4000-8000-000000000002';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000002'), 'hybrid',
  'approved hybrid -> online stores previous_mode = hybrid');

-- A pending event does not set it.
update public.events set mode = 'online', venue_name = null, city = null
  where id = '32000000-0000-4000-8000-000000000003';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000003'), null,
  'a pending event moving online does not set previous_mode');

-- A logged-in owner (not trusted) moving an approved event online: the path real users take.
-- The edit sends the event to re-review, and previous_mode is set from the approved state.
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, venue_name, city,
  registration_mode, status, submitted_by, created_by, approved_at) values
  ('32000000-0000-4000-8000-000000000004', 'meetups', '{web}', 'Owner Edited Meetup',
   'An approved in-person meetup that its owner moves online.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'in_person', 'Hall D', 'colombo', 'none', 'approved',
   '12000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000003', now());

select set_config('request.jwt.claims',
  '{"sub": "12000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
update public.events set mode = 'online', venue_name = null, city = null
  where id = '32000000-0000-4000-8000-000000000004';
reset role;
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000004'), 'in_person',
  'owner moving an approved event online stores previous_mode');
select is((select status from public.events where id = '32000000-0000-4000-8000-000000000004'), 'pending',
  'and the edit sends it to re-review');

-- A user insert never starts with previous_mode set (the reset trigger; there is no column grant
-- either, so this runs as postgres with the user's JWT to reach the trigger).
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode,
  registration_mode, submitted_by, previous_mode, host_page_id) values
  ('32000000-0000-4000-8000-000000000005', 'meetups', '{web}', 'New Online Meetup',
   'A new online meetup that tries to claim it moved online.', now() + interval '12 days',
   now() + interval '12 days 2 hours', 'online', 'none',
   '12000000-0000-4000-8000-000000000003', 'in_person', '22000000-0000-4000-8000-000000000001');
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000005'), null,
  'a user-created event starts with previous_mode null');
select set_config('request.jwt.claims', '', true);

select * from finish();
rollback;
