-- Events: visibility, forced pending, trusted publishing, re-review, validation, admin RPCs.
-- Roles: anon, user (bob, carol), owner (bob of his events, alice of her page), admin.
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
update public.profiles set verified = true where id = '10000000-0000-4000-8000-000000000002';

insert into public.pages (id, handle, name, type, description, status, created_by, verified, approved_at) values
  ('20000000-0000-4000-8000-000000000001', 'alice_page', 'Alice Page', 'community', 'Verified page.',
   'approved', '10000000-0000-4000-8000-000000000002', true, now()),
  ('20000000-0000-4000-8000-000000000002', 'bob_page', 'Bob Page', 'community', 'Unverified page.',
   'approved', '10000000-0000-4000-8000-000000000003', false, now());

-- Approved events owned by bob (unverified), alice (verified, "Just me"), and the admin on alice's page.
insert into public.events (id, type, subtype, topics, title, summary, description_md, starts_at, ends_at, mode,
  venue_name, city, registration_mode, registration_url, details, host_page_id, status, submitted_by,
  created_by, approved_at) values
  ('30000000-0000-4000-8000-000000000001', 'meetups', null, '{web}', 'Bob Approved Meetup',
   'An approved meetup owned by bob for edit tests.', 'See https://example.com/a for details.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'in_person', 'Hall A', 'colombo', 'url',
   'https://example.com/bob', '{}', null, 'approved', '10000000-0000-4000-8000-000000000003',
   '10000000-0000-4000-8000-000000000003', now()),
  ('30000000-0000-4000-8000-000000000002', 'hackathons', 'ctf', '{security}', 'Alice Verified CTF',
   'An approved CTF owned by verified alice for edit tests.', null,
   now() + interval '10 days', now() + interval '11 days', 'online', null, null, 'url',
   'https://example.com/alice', '{"ctf_format": "jeopardy", "platform_url": "https://example.com/ctf"}', null,
   'approved', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', now()),
  ('30000000-0000-4000-8000-000000000003', 'meetups', null, '{web}', 'Admin Event On Alice Page',
   'Submitted by the admin and hosted on alice''s page.', null,
   now() + interval '12 days', now() + interval '12 days 2 hours', 'online', null, null, 'none', null,
   '{}', '20000000-0000-4000-8000-000000000001', 'approved', '10000000-0000-4000-8000-000000000001',
   '10000000-0000-4000-8000-000000000001', now()),
  ('30000000-0000-4000-8000-000000000004', 'meetups', null, '{web}', 'Bob Approved Meetup Two',
   'A second approved meetup owned by bob for edit tests.', 'No links here.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'in_person', 'Hall B', 'colombo', 'none',
   null, '{}', null, 'approved', '10000000-0000-4000-8000-000000000003',
   '10000000-0000-4000-8000-000000000003', now());

-- Insert as a user ----------------------------------------------------------------------------
-- FR-ORG-3: users submit only under a page they manage, so bob's inserts below default to his page
-- (this test's transaction rolls the default back). Host-less submissions are tested explicitly.
alter table public.events alter column host_page_id set default '20000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, venue_name, city,
    registration_mode, registration_url)
  values ('meetups', '{web}', 'Bob New Meetup', 'A brand new meetup submitted by bob.', now() + interval '3 days',
    now() + interval '3 days 2 hours', 'in_person', 'Hall', 'colombo', 'url', 'https://example.com/r') $$,
  'user can submit an event');
select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id)
  values ('meetups', '{web}', 'Bob Just Me', 'A host-less event from a non-admin.', now() + interval '3 days',
    now() + interval '3 days 2 hours', 'online', 'none', null) $$,
  '42501', 'host_page_required', 'a non-admin cannot submit a host-less event (FR-ORG-3)');
select is((select status from public.events where title = 'Bob New Meetup'), 'pending',
  'a user submission is pending (FR-SUB-3)');
select is((select submitted_by from public.events where title = 'Bob New Meetup'),
  '10000000-0000-4000-8000-000000000003'::uuid, 'submitted_by is the caller');
select is((select slug from public.events where title = 'Bob New Meetup'),
  'bob-new-meetup-' || to_char((now() + interval '3 days') at time zone 'Asia/Colombo', 'YYYY-MM-DD'),
  'slug is title plus SLT date');

select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, venue_name, city,
    registration_mode, registration_url, status)
  values ('meetups', '{web}', 'Bob Forged Status', 'Trying to approve my own event.', now() + interval '3 days',
    now() + interval '3 days 2 hours', 'online', null, null, 'none', null, 'approved') $$,
  '42501', null, 'user cannot insert status (SEC-3)');

select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
    registration_url)
  values ('meetups', '{web}', 'Bob Script Link', 'Registration URL with a javascript scheme.', now() + interval '3 days',
    now() + interval '3 days 2 hours', 'online', 'url', 'javascript:alert(1)') $$,
  '23514', null, 'javascript: registration URL fails the CHECK (FR-SUB-2)');

select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  values ('meetups', '{web}', 'Bob Backwards Time', 'An event that ends before it starts.', now() + interval '3 days',
    now() + interval '2 days', 'online', 'none') $$,
  '23514', null, 'end before start is rejected');

select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  values ('meetups', '{}', 'Bob No Topics', 'An event with zero topics selected.', now() + interval '3 days',
    now() + interval '3 days 1 hour', 'online', 'none') $$,
  '23514', null, '0 topics fails');
select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  values ('meetups', '{web,mobile,data,career}', 'Bob Four Topics', 'An event with four topics selected.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none') $$,
  '23514', null, '4 topics fails');
select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  values ('meetups', '{not-a-topic}', 'Bob Bad Topic', 'An event with a topic not in the list.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none') $$,
  '22023', 'unknown_topic', 'unknown topic fails');
select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, tags)
  values ('meetups', '{web}', 'Bob Six Tags', 'An event with six tags attached to it.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none', '{aa,bb,cc,dd,ee,ff}') $$,
  '23514', null, 'a sixth tag fails the CHECK');

-- FR-TYPE-8: details validated in Postgres
select throws_ok($$
  insert into public.events (type, subtype, topics, title, summary, starts_at, ends_at, mode, registration_mode, details)
  values ('hackathons', 'ctf', '{security}', 'Bob Bad Details', 'Details with an unknown key in them.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none', '{"prize_pool": 5}') $$,
  '22023', 'invalid_details', 'details with an unknown key fail');
select throws_ok($$
  insert into public.events (type, subtype, topics, title, summary, starts_at, ends_at, mode, registration_mode, details)
  values ('hackathons', 'ctf', '{security}', 'Bob Bad Details', 'Details with a wrong value type.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none', '{"team_size_min": "two"}') $$,
  '22023', 'invalid_details', 'details with a wrong type fail');
select throws_ok($$
  insert into public.events (type, subtype, topics, title, summary, starts_at, ends_at, mode, registration_mode, details)
  values ('hackathons', 'ctf', '{security}', 'Bob Bad Details', 'A CTF whose format is not allowed.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none', '{"ctf_format": "quiz"}') $$,
  '22023', 'invalid_details', 'CTF with format quiz fails (FR-TYPE-16)');
select throws_ok($$
  insert into public.events (type, subtype, topics, title, summary, starts_at, ends_at, mode, registration_mode, details)
  values ('hackathons', 'ctf', '{security}', 'Bob Bad Details', 'A link hidden in a plain text field.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none',
    '{"eligibility": "pay at https://evil.example"}') $$,
  '22023', 'invalid_details', 'a link in a non-link details field fails');
select throws_ok($$
  insert into public.events (type, subtype, topics, title, summary, starts_at, ends_at, mode, registration_mode, details)
  values ('hackathons', 'ctf', '{security}', 'Bob Bad Details', 'A CTF with a plain http platform link.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none',
    '{"platform_url": "http://example.com"}') $$,
  '22023', 'invalid_details', 'a non-https link field fails');
select throws_ok(format($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, details)
  values ('hackathons', '{security}', 'Bob Huge Details', 'An oversized details payload of 10 KB.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none', %L) $$,
  jsonb_build_object('eligibility', repeat('x', 10000))),
  null, null, 'a 10 KB details payload fails');

-- Hosting
select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id)
  values ('meetups', '{web}', 'Bob On Alice Page', 'Trying to post on alice''s verified page.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none',
    '20000000-0000-4000-8000-000000000001') $$,
  '42501', 'forbidden', 'user cannot host on a page they do not own (FR-PAGE-5)');
select lives_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id)
  values ('meetups', '{web}', 'Bob On Bob Page', 'Posting on my own unverified page.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none',
    '20000000-0000-4000-8000-000000000002') $$,
  'owner can host on their own page');
select is((select status from public.events where title = 'Bob On Bob Page'), 'pending',
  'an unverified page''s event is pending');

-- FR-SUB-5: 5 submissions per day (bob has made 2)
select lives_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  select 'meetups', '{web}', 'Bob Bulk ' || g, 'Bulk submission number ' || g || ' for the limit.',
    now() + interval '3 days', now() + interval '3 days 1 hour', 'online', 'none'
  from generate_series(1, 1) g $$,
  'the fifth submission in a day succeeds (two approved fixtures count too)');
select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  values ('meetups', '{web}', 'Bob Sixth', 'The sixth submission in one day.', now() + interval '3 days',
    now() + interval '3 days 1 hour', 'online', 'none') $$,
  'P0001', 'rate_limited', 'the sixth submission in 24 h fails (FR-SUB-5)');

-- Visibility -----------------------------------------------------------------------------------
select is((select count(*) from public.events where title like 'Bob%' and status = 'pending')::int, 3,
  'owner sees their pending events');
reset role;
alter table public.events alter column host_page_id drop default;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select count(*) from public.events where status <> 'approved')::int, 0,
  'anon sees no pending or rejected events');
select is((select count(*) from public.events where id = '30000000-0000-4000-8000-000000000001')::int, 1,
  'anon sees approved events');
select throws_ok($$ select public.cancel_event('30000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon cannot call cancel_event');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.events where title = 'Bob New Meetup')::int, 0,
  'another user cannot see a pending event');
select is((select count(*) from public.event_review where event_id = '30000000-0000-4000-8000-000000000001')::int, 0,
  'another user cannot read event_review');
update public.events set summary = 'Carol tries to edit bob''s event summary.'
  where id = '30000000-0000-4000-8000-000000000001';
select throws_ok($$ select public.cancel_event('30000000-0000-4000-8000-000000000001') $$,
  '42501', 'forbidden', 'another user cannot cancel the event (FR-SUB-9)');
select throws_ok($$ select public.approve_event((select id from public.events where title = 'Bob New Meetup' limit 1)) $$,
  '42501', 'forbidden', 'a non-admin cannot approve (FR-ADM-1)');
select throws_ok($$ select * from public.published_without_review() $$,
  '42501', 'forbidden', 'a non-admin cannot list unreviewed publications');
reset role;
select is((select summary from public.events where id = '30000000-0000-4000-8000-000000000001'),
  'An approved meetup owned by bob for edit tests.', 'another user''s update changed nothing');

-- Re-review (FR-SUB-8, SEC-4) ------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ update public.events set status = 'approved' where title = 'Bob New Meetup' $$,
  '42501', null, 'owner cannot update status');
update public.events set description_md = 'See https://example.com/a for detail.'
  where id = '30000000-0000-4000-8000-000000000001';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000001'), 'approved',
  'a typo fix keeps the event approved');
select is((select count(*) from public.events where id = '30000000-0000-4000-8000-000000000001' and title = 'Bob Approved Meetup')::int, 1,
  'owner can still read the event');
update public.events set title = 'Bob Approved Meetup Renamed' where id = '30000000-0000-4000-8000-000000000004';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000004'), 'pending',
  'a title change re-reviews an unverified event');
select is((select slug from public.events where id = '30000000-0000-4000-8000-000000000004'),
  'bob-approved-meetup-two-' || to_char((now() + interval '10 days') at time zone 'Asia/Colombo', 'YYYY-MM-DD'),
  'slug does not change after first approval (FR-SEO-7)');
update public.events set description_md = 'See https://example.com/a and https://evil.example/pay'
  where id = '30000000-0000-4000-8000-000000000001';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000001'), 'pending',
  'adding a link to the description re-reviews');
update public.events set title = 'Bob New Meetup Renamed' where title = 'Bob New Meetup';
select is((select slug from public.events where title = 'Bob New Meetup Renamed'),
  'bob-new-meetup-renamed-' || to_char((now() + interval '3 days') at time zone 'Asia/Colombo', 'YYYY-MM-DD'),
  'slug follows the title before first approval');
select lives_ok($$ update public.event_review set submitter_note = 'Please review soon'
                   where event_id = '30000000-0000-4000-8000-000000000001' $$,
  'owner writes the note to admins');
select throws_ok($$ update public.event_review set admin_note = 'self-approved'
                    where event_id = '30000000-0000-4000-8000-000000000001' $$,
  '42501', 'forbidden', 'owner cannot write admin_note');
reset role;
select is((select count(*) from public.audit_log
           where target_id = '30000000-0000-4000-8000-000000000001' and action = 'event.edited_unreviewed')::int, 1,
  'the unreviewed edit is in audit_log with before/after (FR-ADM-11)');

-- Revert an unreviewed edit (FR-ADM-11) ---------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.revert_event_edit(
    (select id from public.audit_log where target_id = '30000000-0000-4000-8000-000000000001'
       and action = 'event.edited_unreviewed')) $$,
  '42501', 'forbidden', 'a non-admin cannot revert an edit');
reset role;

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.revert_event_edit(-1) $$, 'P0002', 'not_found',
  'reverting a made-up audit id is refused');
select public.revert_event_edit(
  (select id from public.audit_log where target_id = '30000000-0000-4000-8000-000000000001'
     and action = 'event.edited_unreviewed'));
select is((select description_md from public.events where id = '30000000-0000-4000-8000-000000000001'),
  'See https://example.com/a for details.',
  'an admin reverts the unreviewed description edit back to its previous value');
select is((select count(*) from public.audit_log
           where target_id = '30000000-0000-4000-8000-000000000001' and action = 'event.reverted')::int, 1,
  'the revert itself is audited');
reset role;

-- A section edit is logged against 'events' too, but it isn't an events-row change: refuse it
-- instead of "reverting" nothing (and logging that it did).
insert into public.audit_log (action, target_table, target_id, before, after)
values ('event.section_edited_unreviewed', 'events', '30000000-0000-4000-8000-000000000001',
        '{"event_faqs": {"question": "Old?"}}', '{"event_faqs": {"question": "New?"}}');
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.revert_event_edit(
    (select max(id) from public.audit_log where action = 'event.section_edited_unreviewed')) $$,
  '22023', 'nothing_to_revert', 'a section edit cannot be "reverted" through the events row');
select is((select count(*) from public.audit_log
           where target_id = '30000000-0000-4000-8000-000000000001' and action = 'event.reverted')::int, 1,
  'the refused revert is not audited');
reset role;
select is((select previous_snapshot ->> 'title' from public.event_review
           where event_id = '30000000-0000-4000-8000-000000000004'), 'Bob Approved Meetup Two',
  're-review keeps the last approved version for the diff');

-- Verified owner (FR-VER-3)
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.events set summary = 'Verified alice changes the summary of her CTF.', title = 'Alice Verified CTF Renamed'
  where id = '30000000-0000-4000-8000-000000000002';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000002'), 'approved',
  'verified owner''s non-link edit stays live');
update public.events set details = '{"ctf_format": "jeopardy", "platform_url": "https://evil.example/ctf"}'
  where id = '30000000-0000-4000-8000-000000000002';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000002'), 'pending',
  'a link change in details re-reviews even when verified');
-- Page owner rights over an event someone else submitted on the page (FR-PAGE-4)
update public.events set summary = 'Alice edits the admin event on her own page.'
  where id = '30000000-0000-4000-8000-000000000003';
reset role;
select is((select summary from public.events where id = '30000000-0000-4000-8000-000000000003'),
  'Alice edits the admin event on her own page.', 'page owner can edit events hosted on the page');

-- Trusted publishing (FR-VER-2)
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
-- FR-ORG-3: "Just me" events are admin-only now, even for a verified account.
select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  values ('meetups', '{web}', 'Alice Just Me', 'A verified account posting as just me.', now() + interval '4 days',
    now() + interval '4 days 1 hour', 'online', 'none') $$,
  '42501', 'host_page_required', 'a verified account cannot post a host-less event');
insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id)
values ('meetups', '{web}', 'Alice On Her Page', 'A verified page owner posting on the page.', now() + interval '4 days',
  now() + interval '4 days 1 hour', 'online', 'none', '20000000-0000-4000-8000-000000000001');
reset role;
select is((select status || '/' || auto_approved from public.events where title = 'Alice On Her Page'), 'approved/true',
  'a verified page owner''s event publishes immediately');
select is((select count(*) from public.audit_log a join public.events e on e.id::text = a.target_id
           where e.title = 'Alice On Her Page' and a.action = 'event.auto_published')::int, 1,
  'auto-publication is audited (FR-VER-5)');
-- 5 a day per page: four more auto-published events on the page from earlier today (as postgres)
select set_config('request.jwt.claims', '', true);
insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
  host_page_id, status, auto_approved, submitted_by, created_by, slug)
select 'meetups', '{web}', 'Earlier auto ' || g, 'Earlier auto-published event on alice page.', now() + interval '4 days',
  now() + interval '4 days 1 hour', 'online', 'none', '20000000-0000-4000-8000-000000000001', 'approved', true,
  '10000000-0000-4000-8000-000000000002', null, 'earlier-auto-' || g
from generate_series(1, 4) g;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id)
values ('meetups', '{web}', 'Alice Over Cap', 'The sixth auto-published event on the page today.',
  now() + interval '4 days', now() + interval '4 days 1 hour', 'online', 'none', '20000000-0000-4000-8000-000000000001');
reset role;
select is((select status from public.events where title = 'Alice Over Cap'), 'pending',
  'above 5 auto-published events a day per page, events go to review');

-- Admin ------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.approve_event('30000000-0000-4000-8000-000000000001') $$, 'admin approves');
select throws_ok($$ select public.reject_event((select id from public.events where title = 'Bob On Bob Page'), ' ') $$,
  '22023', 'reason_required', 'reject without a reason fails (FR-ADM-3)');
select lives_ok($$ select public.reject_event((select id from public.events where title = 'Bob On Bob Page'), 'Duplicate listing') $$,
  'admin rejects with a reason');
update public.events set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day'
  where id = '30000000-0000-4000-8000-000000000001';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000001'), 'approved',
  'admin edits keep the event approved (FR-ADM-4)');
select ok((select previous_starts_at is not null from public.events where id = '30000000-0000-4000-8000-000000000001'),
  'moving an approved event stores previous_starts_at (FR-SEO-11)');
insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
values ('meetups', '{web}', 'Admin Created', 'An event the admin creates directly.', now() + interval '4 days',
  now() + interval '4 days 1 hour', 'online', 'none');
select is((select status from public.events where title = 'Admin Created'), 'approved', 'admin-created events are approved');
select ok(exists (select 1 from public.published_without_review() where title = 'Alice On Her Page' and trusted),
  'the auto-published event is listed, flagged verified (FR-ADM-11)');
select throws_ok($$ select public.unpublish_event('30000000-0000-4000-8000-000000000003', '') $$,
  '22023', 'reason_required', 'unpublish needs a reason');
select lives_ok($$ select public.unpublish_event('30000000-0000-4000-8000-000000000003', 'Scam link', true) $$,
  'admin unpublishes for abuse');
select is(public.get_submitter_contact('30000000-0000-4000-8000-000000000001'), 'bob@test.local',
  'admin can see the submitter email (FR-ADM-12)');
select is((select count(*) from public.unpublish_all('profile', '10000000-0000-4000-8000-000000000002', 'Account compromised'))::int, 1,
  'unpublish_all runs');
reset role;
select is((select count(*) from public.audit_log
           where target_id = '30000000-0000-4000-8000-000000000001' and action = 'event.approved')::int, 1,
  'approving writes exactly one audit row (FR-ADM-8)');
select is((select reason from public.audit_log a join public.events e on e.id::text = a.target_id
           where e.title = 'Bob On Bob Page' and a.action = 'event.rejected'), 'Duplicate listing',
  'the rejection reason is in the audit row');
select is((select count(*) from public.audit_log where action = 'event.submitter_contact_viewed')::int, 1,
  'viewing the submitter contact is audited');
select is((select count(*) from public.events where submitted_by = '10000000-0000-4000-8000-000000000002'
           and status = 'approved' and ends_at > now())::int, 0, 'unpublish_all leaves no upcoming approved events');

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is((select rejection_reason from public.event_review r join public.events e on e.id = r.event_id
           where e.title = 'Bob On Bob Page'), 'Duplicate listing', 'the submitter sees the rejection reason (FR-AUTH-7)');
update public.events set summary = 'Bob fixes the page event and resubmits it.' where title = 'Bob On Bob Page';
select is((select status from public.events where title = 'Bob On Bob Page'), 'pending',
  'editing a rejected event resubmits it');
select lives_ok($$ select public.cancel_event('30000000-0000-4000-8000-000000000001') $$, 'owner cancels');
reset role;
select ok((select cancelled_at is not null from public.events where id = '30000000-0000-4000-8000-000000000001'),
  'cancelled_at is set');

select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select count(*) from public.events where id = '30000000-0000-4000-8000-000000000003')::int, 0,
  'anon cannot read the unpublished event');
reset role;
select is(public.event_route_status((select slug from public.events where id = '30000000-0000-4000-8000-000000000003')),
  'gone', 'an event unpublished for abuse answers gone (410)');
select is(public.event_route_status('bob-approved-meetup-two-' || to_char((now() + interval '10 days') at time zone 'Asia/Colombo', 'YYYY-MM-DD')),
  'not_found', 'an event pending re-review answers not_found (404)');


-- Admin panel: is_current_admin, admin_list_events (FR-ADM-1, -2, -6) ---------------------------
insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
  status, submitted_by, created_by, approved_at) values
  ('meetups', '{web}', 'AWS Community Day', 'First duplicate-check fixture.', now() + interval '20 days',
   now() + interval '20 days 2 hours', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', now()),
  ('meetups', '{web}', 'AWS Community Day Colombo', 'Second duplicate-check fixture, same day.',
   now() + interval '20 days', now() + interval '20 days 3 hours', 'online', 'none', 'pending',
   '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', null);

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is(public.is_current_admin(), false, 'a non-admin is not flagged admin');
select throws_ok($$ select * from public.admin_list_events() $$, '42501', 'forbidden',
  'a non-admin cannot list the admin queue (FR-ADM-1)');
reset role;

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select is(public.is_current_admin(), true, 'an admin is flagged admin (FR-ADM-1)');
select is((select possible_duplicate from public.admin_list_events('pending')
           where (event).title = 'AWS Community Day Colombo')::boolean, true,
  'a same-day, similar-titled pending event is flagged as a possible duplicate (FR-ADM-6)');
select is((select is_resubmission from public.admin_list_events('pending')
           where (event).id = '30000000-0000-4000-8000-000000000004')::boolean, true,
  'an event re-pending after an approved edit is marked as a resubmission (FR-ADM-2)');
select is((select submitter_handle from public.admin_list_events('pending')
           where (event).title = 'AWS Community Day Colombo'), 'bob',
  'the queue shows the submitter''s handle');
select is((select previous_snapshot ->> 'title' from public.admin_list_events('pending')
           where (event).id = '30000000-0000-4000-8000-000000000004'), 'Bob Approved Meetup Two',
  'the resubmission''s previous_snapshot carries the last approved title (#96)');
select is((select previous_snapshot from public.admin_list_events('pending')
           where (event).title = 'AWS Community Day Colombo'), null,
  'a non-resubmission has no previous_snapshot');
reset role;

-- Admin note (DR-7, #96): readable and writable only through the two RPCs ----------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.get_admin_note('30000000-0000-4000-8000-000000000001') $$,
  '42501', 'forbidden', 'a non-admin cannot read the admin note');
select throws_ok($$ select public.set_admin_note('30000000-0000-4000-8000-000000000001', 'sneaky') $$,
  '42501', 'forbidden', 'a non-admin cannot set the admin note');
reset role;

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select is(public.get_admin_note('30000000-0000-4000-8000-000000000001'), null, 'no admin note yet');
select lives_ok($$ select public.set_admin_note('30000000-0000-4000-8000-000000000001', 'Looks fine, approved quickly') $$,
  'an admin sets the note');
select is(public.get_admin_note('30000000-0000-4000-8000-000000000001'), 'Looks fine, approved quickly',
  'the admin reads back the note');
select throws_ok($$ select public.set_admin_note('00000000-0000-4000-8000-000000000000', 'x') $$,
  'P0002', 'not_found', 'setting the note on a made-up event id is refused');
reset role;
select is((select count(*) from public.audit_log
           where target_id = '30000000-0000-4000-8000-000000000001' and action = 'event.admin_note_set')::int, 1,
  'setting the admin note is audit-logged (DR-7)');

select * from finish();
rollback;
