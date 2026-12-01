-- Event sections (SEC-16): visibility follows the event, writes need owner rights, row limits,
-- schedule integrity, and re-review (FR-SUB-8, FR-VER-3).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');
update public.profiles set verified = true where id = '10000000-0000-4000-8000-000000000002';

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, created_by, approved_at) values
  -- bob: approved hackathon, approved meetup, pending meetup
  ('30000000-0000-4000-8000-000000000001', 'hackathons', '{security}', 'Bob Hackathon', 'Approved hackathon of bob.',
   now() + interval '10 days', now() + interval '11 days', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000003', null, now()),
  ('30000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Bob Meetup', 'Approved meetup of bob for tests.',
   now() + interval '10 days', now() + interval '10 days 3 hours', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000003', null, now()),
  ('30000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Bob Pending', 'Pending meetup of bob for tests.',
   now() + interval '10 days', now() + interval '10 days 3 hours', 'online', 'none', 'pending',
   '10000000-0000-4000-8000-000000000003', null, null),
  -- alice (verified): approved meetup
  ('30000000-0000-4000-8000-000000000004', 'meetups', '{web}', 'Alice Meetup', 'Approved meetup of verified alice.',
   now() + interval '10 days', now() + interval '10 days 3 hours', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000002', null, now());
insert into public.event_people (id, event_id, name, role) values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000003', 'Hidden Speaker', 'speaker'),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 'Visible Speaker', 'speaker'),
  ('40000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', 'Alice Speaker', 'speaker');
insert into public.event_faq (id, event_id, kind, question, answer) values
  ('40000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000001', 'faq', 'Team size?', 'Up to 4.');

-- anon
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select count(*) from public.event_people where event_id = '30000000-0000-4000-8000-000000000003')::int, 0,
  'anon cannot read People of a pending event');
select is((select count(*) from public.event_people where event_id = '30000000-0000-4000-8000-000000000002')::int, 1,
  'anon reads People of an approved event');
reset role;

-- another user
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.event_people (event_id, name, role)
                    values ('30000000-0000-4000-8000-000000000002', 'Intruder', 'host') $$,
  '42501', null, 'user cannot add People to someone else''s event');
delete from public.event_people where id = '40000000-0000-4000-8000-000000000002';
reset role;
select is((select count(*) from public.event_people where id = '40000000-0000-4000-8000-000000000002')::int, 1,
  'user cannot delete People of someone else''s event');

-- owner
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.event_people (event_id, name, role, link_url)
                    values ('30000000-0000-4000-8000-000000000003', 'Bad Link', 'speaker', 'javascript:alert(1)') $$,
  '23514', null, 'a javascript: People link fails the CHECK');
select throws_ok($$ insert into public.event_prizes (event_id, place_label, amount_lkr)
                    values ('30000000-0000-4000-8000-000000000003', 'First', 1000) $$,
  '22023', 'section_not_allowed', 'a meetup cannot have Prizes');
select lives_ok($$ insert into public.event_people (event_id, name, role)
                   select '30000000-0000-4000-8000-000000000003', 'Person ' || g, 'speaker' from generate_series(2, 50) g $$,
  'owner adds People up to 50');
select throws_ok($$ insert into public.event_people (event_id, name, role)
                    values ('30000000-0000-4000-8000-000000000003', 'Person 51', 'speaker') $$,
  '22023', 'too_many_rows', 'the 51st person fails');
select throws_ok($$ insert into public.event_schedule (event_id, starts_at, title)
                    values ('30000000-0000-4000-8000-000000000003', now() + interval '20 days', 'Too late') $$,
  '22023', 'schedule_outside_event', 'a slot outside the event fails');
select throws_ok($$ insert into public.event_schedule (event_id, starts_at, title, person_ids)
                    values ('30000000-0000-4000-8000-000000000003', now() + interval '10 days 1 hour', 'Talk',
                            array['40000000-0000-4000-8000-000000000002'::uuid]) $$,
  '22023', 'person_not_in_event', 'a slot cannot reference a person from another event');
select lives_ok($$ insert into public.event_schedule (event_id, starts_at, title, person_ids)
                   values ('30000000-0000-4000-8000-000000000003', now() + interval '10 days 1 hour', 'Talk',
                           array['40000000-0000-4000-8000-000000000001'::uuid]) $$,
  'a valid slot with this event''s person');
select lives_ok($$ insert into public.event_schedule (event_id, starts_at, title)
                   select '30000000-0000-4000-8000-000000000003', now() + interval '10 days', 'Slot ' || g
                   from generate_series(2, 100) g $$,
  'owner adds Schedule slots up to 100');
select throws_ok($$ insert into public.event_schedule (event_id, starts_at, title)
                    values ('30000000-0000-4000-8000-000000000003', now() + interval '10 days', 'Slot 101') $$,
  '22023', 'too_many_rows', 'the 101st slot fails');

-- re-review
update public.event_people set title = 'Principal Engineer' where id = '40000000-0000-4000-8000-000000000002';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000002'), 'approved',
  'changing a person''s title text publishes without review');
update public.event_faq set answer = 'Up to 5.' where id = '40000000-0000-4000-8000-000000000004';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000001'), 'approved',
  'FAQ edits publish without review');
insert into public.event_prizes (event_id, place_label, amount_lkr)
values ('30000000-0000-4000-8000-000000000001', 'First', 100000);
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000001'), 'pending',
  'inserting a Prize re-reviews the event');
insert into public.event_people (event_id, name, role) values ('30000000-0000-4000-8000-000000000002', 'New Speaker', 'speaker');
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000002'), 'pending',
  'adding a person re-reviews the event');
reset role;
select is((select count(*) from public.audit_log where target_id = '30000000-0000-4000-8000-000000000001'
           and action = 'event.section_edited_unreviewed')::int, 1, 'the FAQ edit is audited');
select is((select reason from public.audit_log where target_id = '30000000-0000-4000-8000-000000000002'
           and action = 'event.rereview'), 'event_people insert', 'the re-review audit row names the section change');

-- verified owner: only link changes re-review
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
insert into public.event_people (event_id, name, role) values ('30000000-0000-4000-8000-000000000004', 'Second', 'speaker');
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000004'), 'approved',
  'verified owner adding a person without a link stays live');
update public.event_people set link_url = 'https://example.com/me' where id = '40000000-0000-4000-8000-000000000003';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000004'), 'pending',
  'verified owner changing a People link re-reviews');
reset role;

-- admin
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.approve_event('30000000-0000-4000-8000-000000000002') $$, 'admin re-approves');
insert into public.event_people (event_id, name, role) values ('30000000-0000-4000-8000-000000000002', 'Admin Added', 'host');
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000002'), 'approved',
  'admin section edits keep the event approved');
reset role;

select * from finish();
rollback;
