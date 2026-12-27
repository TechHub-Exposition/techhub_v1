-- Key dates (DR-34, FR-TYPE-18, SEC-16): visibility follows the event, writes need owner rights, row
-- limit, one of each single kind, date range, whole days in SLT, and no re-review (FR-SUB-8).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, created_by, approved_at) values
  ('30000000-0000-4000-8000-000000000001', 'hackathons', '{security}', 'Bob Hackathon', 'Approved hackathon of bob.',
   '2027-01-30 09:00+05:30', '2027-01-30 18:00+05:30', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000003', null, now()),
  ('30000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Bob Pending', 'Pending meetup of bob for tests.',
   '2027-01-30 09:00+05:30', '2027-01-30 18:00+05:30', 'online', 'none', 'pending',
   '10000000-0000-4000-8000-000000000003', null, null),
  ('30000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Bob Rejected', 'Rejected meetup of bob for tests.',
   '2027-01-30 09:00+05:30', '2027-01-30 18:00+05:30', 'online', 'none', 'rejected',
   '10000000-0000-4000-8000-000000000003', null, null);
insert into public.event_key_dates (id, event_id, kind, title, at) values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'registration_closes',
   'Registration closes', '2026-11-29 15:00+05:30'),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 'other', 'Hidden', '2027-01-10 00:00+05:30');

select is((select at from public.event_key_dates where id = '40000000-0000-4000-8000-000000000001'),
  '2026-11-29 00:00+05:30'::timestamptz, 'a date without a time is stored as midnight in Sri Lanka');

-- anon
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select count(*) from public.event_key_dates where event_id = '30000000-0000-4000-8000-000000000001')::int, 1,
  'anon reads key dates of an approved event');
select is((select count(*) from public.event_key_dates where event_id = '30000000-0000-4000-8000-000000000002')::int, 0,
  'anon cannot read key dates of a pending event');
select throws_ok($$ insert into public.event_key_dates (event_id, title, at)
                    values ('30000000-0000-4000-8000-000000000001', 'Nope', '2027-01-10 00:00+05:30') $$,
  '42501', null, 'anon cannot add a key date');
reset role;

-- another user
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.event_key_dates (event_id, title, at)
                    values ('30000000-0000-4000-8000-000000000001', 'Intruder', '2027-01-10 00:00+05:30') $$,
  '42501', null, 'user cannot add a key date to someone else''s event');
update public.event_key_dates set title = 'Hacked' where id = '40000000-0000-4000-8000-000000000001';
delete from public.event_key_dates where id = '40000000-0000-4000-8000-000000000001';
reset role;
select is((select title from public.event_key_dates where id = '40000000-0000-4000-8000-000000000001'),
  'Registration closes', 'user cannot change or delete a key date of someone else''s event');

-- owner
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.event_key_dates (event_id, kind, title, at)
                    values ('30000000-0000-4000-8000-000000000001', 'registration_closes', 'Again', '2027-01-10 00:00+05:30') $$,
  '23505', null, 'a second "registration closes" fails');
select throws_ok($$ insert into public.event_key_dates (event_id, title, at)
                    values ('30000000-0000-4000-8000-000000000001', 'See https://evil.example', '2027-01-10 00:00+05:30') $$,
  '23514', null, 'a URL in the title fails');
select throws_ok($$ insert into public.event_key_dates (event_id, title, at)
                    values ('30000000-0000-4000-8000-000000000001', 'Too early', '2025-01-10 00:00+05:30') $$,
  '22023', 'key_date_out_of_range', 'a date more than a year before the start fails');
select throws_ok($$ update public.event_key_dates set event_id = '30000000-0000-4000-8000-000000000002'
                    where id = '40000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'a key date cannot be moved to another event');
select lives_ok($$ insert into public.event_key_dates (event_id, kind, title, at)
                   values ('30000000-0000-4000-8000-000000000001', 'main_event', 'Final', '2026-12-01 00:00+05:30') $$,
  'owner adds the main event');
select results_eq($$ select at, has_time from public.event_key_dates
                     where event_id = '30000000-0000-4000-8000-000000000001' and kind = 'main_event' $$,
  $$ values ('2027-01-30 00:00+05:30'::timestamptz, false) $$, 'the main event takes the event''s last day, whatever was sent');
update public.event_key_dates set at = '2026-12-05 00:00+05:30' where id = '40000000-0000-4000-8000-000000000001';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000001'), 'approved',
  'extending a deadline keeps the event live');
delete from public.event_key_dates where id = '40000000-0000-4000-8000-000000000001';
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000001'), 'approved',
  'removing a key date keeps the event live');
select lives_ok($$ insert into public.event_key_dates (event_id, title, at)
                   select '30000000-0000-4000-8000-000000000001', 'Date ' || g, '2027-01-10 00:00+05:30'
                   from generate_series(2, 20) g $$, 'owner adds up to 20 key dates');
select throws_ok($$ insert into public.event_key_dates (event_id, title, at)
                    values ('30000000-0000-4000-8000-000000000001', 'Date 21', '2027-01-10 00:00+05:30') $$,
  '22023', 'too_many_rows', 'the 21st key date fails');
insert into public.event_key_dates (event_id, title, at)
values ('30000000-0000-4000-8000-000000000003', 'Any type', '2027-01-10 00:00+05:30');
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000003'), 'pending',
  'adding a key date to a rejected event resubmits it');
reset role;
select cmp_ok((select count(*) from public.audit_log where target_id = '30000000-0000-4000-8000-000000000001'
               and action = 'event.section_edited_unreviewed')::int, '>=', 3, 'key date edits are audited');

-- moving the event moves its main event date
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
update public.events set starts_at = '2027-02-06 09:00+05:30', ends_at = '2027-02-06 18:00+05:30'
where id = '30000000-0000-4000-8000-000000000001';
reset role;
select is((select at from public.event_key_dates
           where event_id = '30000000-0000-4000-8000-000000000001' and kind = 'main_event'), '2027-02-06 00:00+05:30'::timestamptz,
  'the main event date follows the event');
update public.events set ends_at = '2027-02-09 00:00+05:30' where id = '30000000-0000-4000-8000-000000000001';
select is((select at from public.event_key_dates
           where event_id = '30000000-0000-4000-8000-000000000001' and kind = 'main_event'), '2027-02-08 00:00+05:30'::timestamptz,
  'a new end alone moves it too, and ending at midnight means the day before');

select * from finish();
rollback;
