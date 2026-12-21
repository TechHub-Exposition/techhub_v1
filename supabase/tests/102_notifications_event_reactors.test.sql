-- In-app notifications: canceled or rescheduled events you reacted to (FR-NOTIF-3, #202).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('80000000-0000-4000-8000-000000000001', 'owner@test.local', '{"full_name": "Owner"}'),
  ('80000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('80000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}'),
  ('80000000-0000-4000-8000-000000000004', 'carol@test.local', '{"full_name": "Carol"}'),
  ('80000000-0000-4000-8000-000000000005', 'gone@test.local', '{"full_name": "Gone User"}'),
  ('80000000-0000-4000-8000-000000000006', 'admin@test.local', '{"full_name": "Ada Staff"}');
insert into public.user_roles (user_id, role) values ('80000000-0000-4000-8000-000000000006', 'admin');
update public.profiles set age_confirmed_at = now();  -- reacting needs it (age gate)
update public.profiles set deleted_at = now() where id = '80000000-0000-4000-8000-000000000005';

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, approved_at) values
  ('81000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Cancel Me', 'An event to be canceled.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '80000000-0000-4000-8000-000000000001', now()),
  ('81000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Rename Me', 'An event with a title-only edit.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '80000000-0000-4000-8000-000000000001', now()),
  ('81000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Still Pending', 'A pending event whose date moves.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'pending',
   '80000000-0000-4000-8000-000000000001', null),
  ('81000000-0000-4000-8000-000000000004', 'meetups', '{web}', 'Reschedule Me', 'An event to be rescheduled.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '80000000-0000-4000-8000-000000000001', now()),
  ('81000000-0000-4000-8000-000000000005', 'meetups', '{web}', 'Cancel And Move', 'Canceled and rescheduled at once.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '80000000-0000-4000-8000-000000000001', now()),
  ('81000000-0000-4000-8000-000000000006', 'meetups', '{web}', 'Move Via Review', 'Date moved by its untrusted owner.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '80000000-0000-4000-8000-000000000001', now());

insert into public.reactions (user_id, event_id, kind) values
  ('80000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'going'),    -- the editor's own reaction
  ('80000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000001', 'interested'),
  ('80000000-0000-4000-8000-000000000003', '81000000-0000-4000-8000-000000000001', 'going'),
  ('80000000-0000-4000-8000-000000000004', '81000000-0000-4000-8000-000000000001', 'interested'),
  ('80000000-0000-4000-8000-000000000005', '81000000-0000-4000-8000-000000000001', 'going'),     -- deleted profile
  ('80000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000002', 'interested'),
  ('80000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000004', 'interested'),
  ('80000000-0000-4000-8000-000000000003', '81000000-0000-4000-8000-000000000004', 'going'),
  ('80000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000005', 'interested'),
  ('80000000-0000-4000-8000-000000000004', '81000000-0000-4000-8000-000000000006', 'going');

select is((select count(*)::int from public.notifications), 0, 'nothing exists before any edit');

-- Cancel: the editor (owner) acts, with their own reaction excluded; the deleted account too -----
select set_config('request.jwt.claims', '{"sub": "80000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.cancel_event('81000000-0000-4000-8000-000000000001');
reset role;

select is((select count(*)::int from public.notifications where kind = 'event.cancelled_for_you'), 3,
  'canceling an event with 3 non-editor, non-deleted reactions writes 3 rows');
select is((select count(*)::int from public.notifications
           where kind = 'event.cancelled_for_you' and user_id = '80000000-0000-4000-8000-000000000001'), 0,
  'the editor''s own reaction gets none');
select is((select count(*)::int from public.notifications
           where user_id = '80000000-0000-4000-8000-000000000005'), 0,
  'a deleted account gets no notification even though it reacted');
select is((select params ->> 'title' from public.notifications
           where kind = 'event.cancelled_for_you' and user_id = '80000000-0000-4000-8000-000000000002'),
  'Cancel Me', 'the notification carries the event title');

-- A title-only edit (no cancel, no date change) notifies no one -------------------------------
select set_config('request.jwt.claims', '{"sub": "80000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
update public.events set title = 'Renamed' where id = '81000000-0000-4000-8000-000000000002';
reset role;
select is((select count(*)::int from public.notifications where event_id = '81000000-0000-4000-8000-000000000002'), 0,
  'a title-only edit notifies no one');

-- A date change on a PENDING event notifies no one --------------------------------------------
select set_config('request.jwt.claims', '{"sub": "80000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
update public.events set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day'
where id = '81000000-0000-4000-8000-000000000003';
reset role;
select is((select count(*)::int from public.notifications where event_id = '81000000-0000-4000-8000-000000000003'), 0,
  'a date change on a pending event notifies no one');

-- Reschedule on an approved event: notifies with old and new starts_at ------------------------
-- As an admin: a non-admin, non-trusted submitter editing starts_at sends the event back for
-- re-review (FR-SUB-9, private.events_before_update), which isn't what this trigger is about.
select set_config('request.jwt.claims', '{"sub": "80000000-0000-4000-8000-000000000006", "role": "authenticated"}', true);
set local role authenticated;
update public.events
set starts_at = now() + interval '20 days', ends_at = now() + interval '20 days 2 hours'
where id = '81000000-0000-4000-8000-000000000004';
reset role;
select is((select count(*)::int from public.notifications where kind = 'event.rescheduled'), 2,
  'rescheduling notifies every reactor (Alice and Bob)');
select is((select (params ->> 'old_starts_at')::timestamptz < (params ->> 'new_starts_at')::timestamptz
           from public.notifications
           where kind = 'event.rescheduled' and user_id = '80000000-0000-4000-8000-000000000002'),
  true, 'the notification carries both the old and the new starts_at');

-- Cancel wins: canceling and moving the date in the same update writes one row, not two --------
-- As an admin, and runs as postgres (cancelled_at is admin/trigger-only, not a column grantable
-- to `authenticated`) - the claims GUC alone is enough for auth.uid() to still exclude the editor.
select set_config('request.jwt.claims', '{"sub": "80000000-0000-4000-8000-000000000006", "role": "authenticated"}', true);
update public.events
set cancelled_at = now(), starts_at = now() + interval '30 days', ends_at = now() + interval '30 days 2 hours'
where id = '81000000-0000-4000-8000-000000000005';
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from public.notifications where event_id = '81000000-0000-4000-8000-000000000005'), 1,
  'canceling and rescheduling in one update writes one row, not two');
select is((select kind from public.notifications where event_id = '81000000-0000-4000-8000-000000000005'),
  'event.cancelled_for_you', 'cancel wins over reschedule when both happen at once');

-- Reschedule through re-review: the untrusted owner's date change sends the event back to
-- pending (nothing yet, the new date isn't public); the admin's re-approval publishes it ---------
select set_config('request.jwt.claims', '{"sub": "80000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
update public.events set starts_at = starts_at + interval '3 days', ends_at = ends_at + interval '3 days'
where id = '81000000-0000-4000-8000-000000000006';
reset role;
select is((select status from public.events where id = '81000000-0000-4000-8000-000000000006'), 'pending',
  'an untrusted owner''s date change goes back to review');
select is((select count(*)::int from public.notifications where event_id = '81000000-0000-4000-8000-000000000006'), 0,
  'no notification while the new date is waiting for review');

select set_config('request.jwt.claims', '{"sub": "80000000-0000-4000-8000-000000000006", "role": "authenticated"}', true);
set local role authenticated;
select public.approve_event('81000000-0000-4000-8000-000000000006');
reset role;
select is((select count(*)::int from public.notifications
           where event_id = '81000000-0000-4000-8000-000000000006' and kind = 'event.rescheduled'
             and user_id = '80000000-0000-4000-8000-000000000004'), 1,
  're-approving the moved event tells its reactors it was rescheduled');

select * from finish();
rollback;
