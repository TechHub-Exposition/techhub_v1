-- FR-PAGE-6, OI-8: events.added_by_techhub marks an event an admin posted without a host page.
-- Visitors can read it, no API role can set it, and the trigger derives it on every write.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('17000000-0000-4000-8000-000000000001', 'staff@test.local', '{"full_name": "Techhub Staff"}'),
  ('17000000-0000-4000-8000-000000000002', 'lead@test.local', '{"full_name": "Club Lead"}');
insert into public.user_roles (user_id, role) values ('17000000-0000-4000-8000-000000000001', 'admin');

select ok(has_column_privilege('anon', 'public.events', 'added_by_techhub', 'select'),
  'visitors can read events.added_by_techhub');
select ok(not has_column_privilege('authenticated', 'public.events', 'added_by_techhub', 'insert'),
  'signed-in users cannot set added_by_techhub on a new event');
select ok(not has_column_privilege('authenticated', 'public.events', 'added_by_techhub', 'update'),
  'signed-in users cannot update added_by_techhub');

-- An admin posts a host-less event through the API.
select set_config('request.jwt.claims', '{"sub": "17000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  values ('meetups', '{web}', 'Staff Listed Meetup',
    'An event Techhub listed itself.', now() + interval '5 days', now() + interval '5 days 2 hours',
    'online', 'none') $$,
  'an admin posts a host-less event');
select lives_ok($$ insert into public.pages (handle, name, type, description)
                   values ('staff_club', 'Staff Club', 'company',
                           'Created by a Techhub admin.') $$,
  'an admin creates a page');
select lives_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id)
  values ('meetups', '{web}', 'Staff Page Meetup',
    'An admin event hosted by a page.', now() + interval '6 days', now() + interval '6 days 2 hours',
    'online', 'none', (select id from public.pages where handle = 'staff_club')) $$,
  'an admin posts an event on a page');
reset role;

select is((select added_by_techhub from public.events where title = 'Staff Listed Meetup'),
  true, 'an admin''s host-less event is added by Techhub');
select is((select added_by_techhub from public.events where title = 'Staff Page Meetup'),
  false, 'an admin''s event on a page is shown under that page, not as added by Techhub');

-- The flag cannot be forged: even a direct DB write is re-derived by the trigger.
update public.events set added_by_techhub = true where title = 'Staff Page Meetup';
select is((select added_by_techhub from public.events where title = 'Staff Page Meetup'),
  false, 'the trigger re-derives the flag on update');

-- Handing the event to a non-admin clears it.
select set_config('request.jwt.claims', '{"sub": "17000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.admin_transfer('event', (select id from public.events where title = 'Staff Listed Meetup'),
                     '17000000-0000-4000-8000-000000000002', 'Organiser claimed the listing') $$,
  'an admin hands the event to its organiser');
reset role;
select is((select added_by_techhub from public.events where title = 'Staff Listed Meetup'),
  false, 'handing the event to a non-admin clears added_by_techhub');

select * from finish();
rollback;
