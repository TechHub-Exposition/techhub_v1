-- event_review privacy (FR-AUTH-7) and hosted_count (FR-PRO-1).
-- Roles: bob submits an event hosted on alice's page; alice owns the page; carol is unrelated.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (as postgres: no JWT, so triggers trust the values) --------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}'),
  ('10000000-0000-4000-8000-000000000004', 'carol@test.local', '{"full_name": "Carol"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');
update public.profiles set handle = 'bob_hosts' where id = '10000000-0000-4000-8000-000000000003';

insert into public.pages (id, handle, name, type, description, status, created_by, approved_at) values
  ('20000000-0000-4000-8000-000000000001', 'alice_page', 'Alice Page', 'community', 'Alice owns this page.',
   'approved', '10000000-0000-4000-8000-000000000002', now());

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
  host_page_id, status, cancelled_at, submitted_by, approved_at) values
  ('30000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Bob Rejected On Alice Page',
   'A rejected meetup that bob submitted on alice''s page.', now() + interval '5 days',
   now() + interval '5 days 2 hours', 'online', 'none', '20000000-0000-4000-8000-000000000001', 'rejected', null,
   '10000000-0000-4000-8000-000000000003', null),
  ('30000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Bob Approved Meetup',
   'An approved meetup that bob hosts and that counts.', now() + interval '6 days',
   now() + interval '6 days 2 hours', 'online', 'none', null, 'approved', null,
   '10000000-0000-4000-8000-000000000003', now()),
  ('30000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Bob Cancelled Meetup',
   'An approved meetup that bob later cancelled, not counted.', now() + interval '7 days',
   now() + interval '7 days 2 hours', 'online', 'none', null, 'approved', now(),
   '10000000-0000-4000-8000-000000000003', now());
update public.event_review set rejection_reason = 'Duplicate listing', admin_note = 'internal: spammy host?'
  where event_id = '30000000-0000-4000-8000-000000000001';

-- admin_note is not readable by API users -----------------------------------------------------
select ok(not has_column_privilege('authenticated', 'public.event_review', 'admin_note', 'SELECT'),
  'authenticated has no SELECT on event_review.admin_note');
select ok(not has_column_privilege('anon', 'public.event_review', 'rejection_reason', 'SELECT'),
  'anon has no SELECT on event_review');

-- Submitter (bob) -----------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is((select rejection_reason from public.event_review where event_id = '30000000-0000-4000-8000-000000000001'),
  'Duplicate listing', 'the submitter sees the rejection reason (FR-AUTH-7)');
select throws_ok($$ select admin_note from public.event_review $$, '42501', null,
  'the submitter cannot read admin_note');
select lives_ok($$ update public.event_review set submitter_note = 'Fixed the duplicate'
                   where event_id = '30000000-0000-4000-8000-000000000001' $$,
  'the submitter still writes the note to admins');
reset role;

-- Host-page owner (alice) ---------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.events where id = '30000000-0000-4000-8000-000000000001')::int, 1,
  'the host-page owner still sees the event');
select is((select count(*) from public.event_review where event_id = '30000000-0000-4000-8000-000000000001')::int, 0,
  'the host-page owner cannot read the rejection reason (FR-AUTH-7: no one else)');
reset role;

-- Unrelated user (carol) ----------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.event_review)::int, 0, 'another user reads no event_review rows');
reset role;

-- Admin -----------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select is((select rejection_reason from public.event_review where event_id = '30000000-0000-4000-8000-000000000001'),
  'Duplicate listing', 'an admin sees the rejection reason');
reset role;

-- hosted_count (FR-PRO-1) -------------------------------------------------------------------------
set local role anon;
select is((public.get_public_profile('bob_hosts') ->> 'hosted_count')::int, 1,
  'hosted_count counts approved events and leaves out cancelled, pending and rejected ones');
reset role;

select * from finish();
rollback;
