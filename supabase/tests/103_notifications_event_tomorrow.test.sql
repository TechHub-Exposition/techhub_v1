-- In-app notifications: "event tomorrow" reminder job and opt-out (FR-NOTIF-4, #203).
--
-- Dates are computed relative to Asia/Colombo "now" so this isn't flaky near UTC midnight; it can
-- still be flaky within a few minutes either side of Asia/Colombo midnight (SLT), same caveat the
-- issue itself notes for the real job.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('90000000-0000-4000-8000-000000000001', 'alice@test.local', '{"full_name": "Alice"}'),
  ('90000000-0000-4000-8000-000000000002', 'bob@test.local', '{"full_name": "Bob"}'),
  ('90000000-0000-4000-8000-000000000003', 'carol@test.local', '{"full_name": "Carol"}');
update public.profiles set age_confirmed_at = now();  -- reacting needs it (age gate)

-- The grant for the opt-out column (acceptance criterion) -----------------------------------------
select ok(has_column_privilege('authenticated', 'public.profile_private', 'notify_reminders', 'update'),
  'authenticated can update their own notify_reminders');
select is((select notify_reminders from public.profile_private
           where user_id = '90000000-0000-4000-8000-000000000001'), true,
  'notify_reminders defaults to on');

-- Bob opts out.
select set_config('request.jwt.claims', '{"sub": "90000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.profile_private set notify_reminders = false where user_id = '90000000-0000-4000-8000-000000000002';
reset role;

-- Fixture events, all approved and ending well after they start -----------------------------------
select set_config('request.jwt.claims', '', true);  -- auth.uid() null: insert as system, like a migration
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, approved_at, cancelled_at) values
  ('91000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Tomorrow Event', 'Starts tomorrow SLT.',
   ((((now() at time zone 'Asia/Colombo')::date + 1)::timestamp + time '12:00') at time zone 'Asia/Colombo'),
   ((((now() at time zone 'Asia/Colombo')::date + 1)::timestamp + time '14:00') at time zone 'Asia/Colombo'),
   'online', 'none', 'approved', '90000000-0000-4000-8000-000000000001', now(), null),
  ('91000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Today Event', 'Later today, not tomorrow.',
   -- Capped at 23:59:59 SLT: from 22:00 SLT, two hours from now is already tomorrow.
   least(now() + interval '2 hours',
     ((((now() at time zone 'Asia/Colombo')::date + 1)::timestamp - interval '1 second') at time zone 'Asia/Colombo')),
   now() + interval '4 hours',
   'online', 'none', 'approved', '90000000-0000-4000-8000-000000000001', now(), null),
  ('91000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Day After Event', 'The day after tomorrow SLT.',
   ((((now() at time zone 'Asia/Colombo')::date + 2)::timestamp + time '12:00') at time zone 'Asia/Colombo'),
   ((((now() at time zone 'Asia/Colombo')::date + 2)::timestamp + time '14:00') at time zone 'Asia/Colombo'),
   'online', 'none', 'approved', '90000000-0000-4000-8000-000000000001', now(), null),
  ('91000000-0000-4000-8000-000000000004', 'meetups', '{web}', 'Canceled Tomorrow Event', 'Tomorrow SLT, but canceled.',
   ((((now() at time zone 'Asia/Colombo')::date + 1)::timestamp + time '12:00') at time zone 'Asia/Colombo'),
   ((((now() at time zone 'Asia/Colombo')::date + 1)::timestamp + time '14:00') at time zone 'Asia/Colombo'),
   'online', 'none', 'approved', '90000000-0000-4000-8000-000000000001', now(), now());

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by) values
  ('91000000-0000-4000-8000-000000000005', 'meetups', '{web}', 'Pending Tomorrow Event', 'Tomorrow SLT, still pending.',
   ((((now() at time zone 'Asia/Colombo')::date + 1)::timestamp + time '12:00') at time zone 'Asia/Colombo'),
   ((((now() at time zone 'Asia/Colombo')::date + 1)::timestamp + time '14:00') at time zone 'Asia/Colombo'),
   'online', 'none', 'pending', '90000000-0000-4000-8000-000000000001');

insert into public.reactions (user_id, event_id, kind) values
  ('90000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', 'interested'),
  ('90000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000001', 'going'),   -- opted out
  ('90000000-0000-4000-8000-000000000003', '91000000-0000-4000-8000-000000000001', 'going'),
  ('90000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000002', 'interested'),
  ('90000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000003', 'going'),
  ('90000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000004', 'interested');

select private.send_event_tomorrow_reminders();

select is((select count(*)::int from public.notifications where kind = 'event.tomorrow'), 2,
  'one row per reacting, opted-in user for the event starting tomorrow SLT');
select is((select count(*)::int from public.notifications
           where kind = 'event.tomorrow' and user_id = '90000000-0000-4000-8000-000000000002'), 0,
  'the opted-out user gets no reminder');
select is((select array_agg(user_id order by user_id) from public.notifications where kind = 'event.tomorrow'),
  array['90000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000003']::uuid[],
  'exactly Alice and Carol are notified');
select is((select count(*)::int from public.notifications where event_id = '91000000-0000-4000-8000-000000000002'), 0,
  'an event starting later today (not tomorrow) gets no reminder');
select is((select count(*)::int from public.notifications where event_id = '91000000-0000-4000-8000-000000000003'), 0,
  'an event starting the day after tomorrow gets no reminder');
select is((select count(*)::int from public.notifications where event_id = '91000000-0000-4000-8000-000000000004'), 0,
  'a canceled event gets no reminder even though it starts tomorrow');
select is((select count(*)::int from public.notifications where event_id = '91000000-0000-4000-8000-000000000005'), 0,
  'a pending event gets no reminder (reactions can''t even exist on one)');
select is((select dedupe_key from public.notifications
           where kind = 'event.tomorrow' and user_id = '90000000-0000-4000-8000-000000000001'),
  'tomorrow:91000000-0000-4000-8000-000000000001', 'the dedupe_key is tomorrow:<event_id>');

-- Idempotent: a second run (manual or scheduled) writes nothing new, even once the first is read -
update public.notifications set read_at = now() where kind = 'event.tomorrow';
select private.send_event_tomorrow_reminders();
select is((select count(*)::int from public.notifications where kind = 'event.tomorrow'), 2,
  'a second run adds nothing, even after the first reminder was read');

select * from finish();
rollback;
