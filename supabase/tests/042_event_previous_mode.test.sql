-- Event previous_mode tracking for "moved online" (FR-SEO-11, issue #98):
-- nullable column + CHECK matching mode, anon/authenticated SELECT only, and trigger rules.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (as postgres: no JWT, so triggers trust the values) --------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('12000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('12000000-0000-4000-8000-000000000002', 'bob@test.local', '{"full_name": "Bob"}');
insert into public.user_roles (user_id, role) values ('12000000-0000-4000-8000-000000000001', 'admin');

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, venue_name, city,
  registration_mode, status, submitted_by, created_by, approved_at) values
  ('32000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Approved In-Person Meetup',
   'An approved in-person meetup that will move online.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'in_person', 'Hall A', 'colombo', 'none', 'approved',
   '12000000-0000-4000-8000-000000000002', '12000000-0000-4000-8000-000000000002', now()),
  ('32000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Approved Hybrid Meetup',
   'An approved hybrid meetup that will move online.', now() + interval '11 days',
   now() + interval '11 days 2 hours', 'hybrid', 'Hall B', 'colombo', 'none', 'approved',
   '12000000-0000-4000-8000-000000000002', '12000000-0000-4000-8000-000000000002', now()),
  ('32000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Pending In-Person Meetup',
   'A pending in-person meetup edited before approval.', now() + interval '12 days',
   now() + interval '12 days 2 hours', 'in_person', 'Hall C', 'colombo', 'none', 'pending',
   '12000000-0000-4000-8000-000000000002', '12000000-0000-4000-8000-000000000002', null),
  ('32000000-0000-4000-8000-000000000004', 'meetups', '{web}', 'Approved Owner Move Meetup',
   'An approved meetup moved online by its unverified owner.', now() + interval '13 days',
   now() + interval '13 days 2 hours', 'in_person', 'Hall D', 'colombo', 'none', 'approved',
   '12000000-0000-4000-8000-000000000002', '12000000-0000-4000-8000-000000000002', now());

-- Schema, CHECK constraint, and grants -----------------------------------------------------------
select col_is_null('public', 'events', 'previous_mode', 'previous_mode is nullable');
select ok(has_column_privilege('anon', 'public.events', 'previous_mode', 'SELECT'),
  'anon can read previous_mode');
select ok(has_column_privilege('authenticated', 'public.events', 'previous_mode', 'SELECT'),
  'authenticated can read previous_mode');
select ok(not has_column_privilege('authenticated', 'public.events', 'previous_mode', 'INSERT'),
  'authenticated cannot insert previous_mode');
select ok(not has_column_privilege('authenticated', 'public.events', 'previous_mode', 'UPDATE'),
  'authenticated cannot update previous_mode');

select throws_ok($$
  update public.events set previous_mode = 'virtual' where id = '32000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'invalid previous_mode value fails CHECK constraint');

-- Admin edits on approved events ------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "12000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;

-- Approved in_person -> online sets previous_mode = 'in_person'
update public.events set mode = 'online' where id = '32000000-0000-4000-8000-000000000001';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000001'),
  'in_person', 'approved in_person -> online sets previous_mode = in_person (FR-SEO-11)');

-- Non-mode edit leaves previous_mode unchanged
update public.events set capacity = 120 where id = '32000000-0000-4000-8000-000000000001';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000001'),
  'in_person', 'non-mode edit leaves previous_mode unchanged');

-- Moving back online -> in_person clears previous_mode
update public.events set mode = 'in_person' where id = '32000000-0000-4000-8000-000000000001';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000001'),
  null, 'moving back online -> in_person clears previous_mode');

-- Approved hybrid -> online sets previous_mode = 'hybrid', and moving back clears it
update public.events set mode = 'online' where id = '32000000-0000-4000-8000-000000000002';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000002'),
  'hybrid', 'approved hybrid -> online sets previous_mode = hybrid (FR-SEO-11)');

update public.events set mode = 'hybrid' where id = '32000000-0000-4000-8000-000000000002';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000002'),
  null, 'moving back online -> hybrid clears previous_mode');

-- Approved in_person -> hybrid does not set previous_mode
update public.events set mode = 'hybrid' where id = '32000000-0000-4000-8000-000000000001';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000001'),
  null, 'approved in_person -> hybrid keeps previous_mode null');

-- Owner (bob) edits -------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "12000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);

-- Direct column write is blocked
select throws_ok($$
  update public.events set previous_mode = 'in_person' where id = '32000000-0000-4000-8000-000000000003' $$,
  '42501', null, 'authenticated cannot update previous_mode directly');

-- Pending event in_person -> online does not set previous_mode
update public.events set mode = 'online' where id = '32000000-0000-4000-8000-000000000003';
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000003'),
  null, 'pending event in_person -> online does not set previous_mode');

-- Approved event moved online by unverified owner records previous_mode and enters re-review
update public.events set mode = 'online' where id = '32000000-0000-4000-8000-000000000004';
select is((select status || '/' || coalesce(previous_mode, 'null')
           from public.events where id = '32000000-0000-4000-8000-000000000004'),
  'pending/in_person', 'unverified owner moving approved event online sets previous_mode and triggers re-review');

-- Admin re-approves: previous_mode is preserved and readable by anon
select set_config('request.jwt.claims', '{"sub": "12000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select lives_ok($$ select public.approve_event('32000000-0000-4000-8000-000000000004') $$,
  'admin re-approves event moved online');

-- Anon can select previous_mode on approved events -------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select previous_mode from public.events where id = '32000000-0000-4000-8000-000000000004'),
  'in_person', 'anon can select previous_mode on approved events');

select * from finish();
rollback;
