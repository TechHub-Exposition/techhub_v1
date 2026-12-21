-- In-app notifications (FR-NOTIF-1, -8, DR-32, #200): the table, RLS, private.notify, the three
-- RPCs, and the retention cleanup. Later issues (#201-#203, #206) add the triggers/cron jobs that
-- call private.notify; this file only exercises the write/read mechanics #200 itself builds.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('60000000-0000-4000-8000-000000000001', 'alice@test.local', '{"full_name": "Alice"}'),
  ('60000000-0000-4000-8000-000000000002', 'bob@test.local', '{"full_name": "Bob"}'),
  ('60000000-0000-4000-8000-000000000003', 'gone@test.local', '{"full_name": "Gone User"}');
update public.profiles set deleted_at = now() where id = '60000000-0000-4000-8000-000000000003';

-- private.notify ---------------------------------------------------------------------------------
select is((select count(*)::int from public.notifications), 0, 'nothing exists yet');

select private.notify(null, 'event.tomorrow', '{}'::jsonb, '/e/x');
select is((select count(*)::int from public.notifications), 0, 'a null user_id writes nothing');

select private.notify('60000000-0000-4000-8000-000000000003', 'event.tomorrow', '{}'::jsonb, '/e/x');
select is((select count(*)::int from public.notifications), 0, 'a deleted profile gets no notification');

select private.notify('60000000-0000-4000-8000-000000000001', 'event.tomorrow',
  jsonb_build_object('title', 'Colombo Devs Meetup'), '/e/colombo-devs-meetup',
  p_dedupe_key => 'tomorrow:event-1');
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000001'), 1,
  'a valid call writes one row');
select is((select params ->> 'title' from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000001'), 'Colombo Devs Meetup',
  'params round-trip');

select private.notify('60000000-0000-4000-8000-000000000001', 'event.tomorrow',
  '{}'::jsonb, '/e/colombo-devs-meetup', p_dedupe_key => 'tomorrow:event-1');
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000001'), 1,
  'the same dedupe_key while unread writes nothing twice');

-- Once the row is read, the same dedupe_key is free to start a new unread row (#206's "a further
-- reply after the first batch was seen" case - the partial unique index only covers unread rows).
update public.notifications set read_at = now()
where user_id = '60000000-0000-4000-8000-000000000001' and dedupe_key = 'tomorrow:event-1';
select private.notify('60000000-0000-4000-8000-000000000001', 'event.tomorrow',
  '{}'::jsonb, '/e/colombo-devs-meetup', p_dedupe_key => 'tomorrow:event-1');
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000001' and dedupe_key = 'tomorrow:event-1'), 2,
  'the same dedupe_key after the first row was read starts a new row');

select private.notify('60000000-0000-4000-8000-000000000002', 'comment.reply', '{}'::jsonb, '/e/y');
select private.notify('60000000-0000-4000-8000-000000000002', 'comment.reply', '{}'::jsonb, '/e/y');
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000002'), 2,
  'with no dedupe_key, every call writes its own row');

-- The table is closed to API roles except a scoped read ------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.notifications'::regclass),
  'notifications has RLS');
select ok(not has_table_privilege('authenticated', 'public.notifications', 'INSERT'),
  'authenticated cannot insert a notification directly');
select ok(not has_table_privilege('anon', 'public.notifications', 'INSERT'),
  'anon cannot insert a notification directly');
select ok(not has_table_privilege('authenticated', 'public.notifications', 'UPDATE'),
  'authenticated cannot update a notification directly');
select ok(not has_table_privilege('authenticated', 'public.notifications', 'DELETE'),
  'authenticated cannot delete a notification directly');
select ok(not has_function_privilege('authenticated', 'private.notify(uuid, text, jsonb, text, uuid, uuid, text)', 'EXECUTE'),
  'authenticated cannot call private.notify');

-- RLS read: own rows only -------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "60000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.notifications), 2, 'Alice sees only her own rows');
reset role;

select set_config('request.jwt.claims', '{"sub": "60000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.notifications), 2, 'Bob sees only his own rows, not Alice''s');
select is(public.notification_unread_count(), 2, 'Bob''s unread count matches his own unread rows');

-- mark_notifications_read / delete_notifications: own rows only, null = all ----------------------
select lives_ok($$ select public.mark_notifications_read() $$, 'Bob can mark all of his own read');
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000002' and read_at is null), 0,
  'marking with null read every one of Bob''s rows');
reset role;

select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000001' and read_at is null), 1,
  'Alice''s unread rows are untouched by Bob''s call');

select set_config('request.jwt.claims', '{"sub": "60000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select test.notif_id from (
  select id as notif_id from public.notifications
  where user_id = '60000000-0000-4000-8000-000000000001' order by id limit 1
) test \gset
select lives_ok(format($$ select public.delete_notifications(array[%L::bigint]) $$, :'notif_id'),
  'Alice can delete one of her own notifications by id');
reset role;
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000001'), 1,
  'only the targeted row was deleted');

select set_config('request.jwt.claims', '{"sub": "60000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.delete_notifications() $$, 'Alice can clear all of her own with null');
reset role;
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000001'), 0, 'all of Alice''s rows are gone');
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000002'), 2,
  'Bob''s rows are untouched by Alice''s clear-all');

select set_config('request.jwt.claims', '', true);
select throws_ok($$ select public.mark_notifications_read() $$, '42501', null,
  'mark_notifications_read refuses an anonymous caller');

-- Retention cleanup (FR-NOTIF-8): 90 days, and at most 200 rows per user --------------------------
delete from public.notifications;

insert into public.notifications (user_id, kind, created_at)
values ('60000000-0000-4000-8000-000000000001', 'event.tomorrow', now() - interval '91 days');
insert into public.notifications (user_id, kind, created_at)
values ('60000000-0000-4000-8000-000000000001', 'event.tomorrow', now() - interval '10 days');
select private.cleanup_notifications();
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000001'), 1,
  'the 91-day-old row is removed, the 10-day-old row stays');

-- Insert oldest first (lowest id), as real usage would: a notification's id always increases
-- with its created_at, since rows are created in real time, one at a time.
insert into public.notifications (user_id, kind, created_at)
select '60000000-0000-4000-8000-000000000002', 'comment.reply', now() - (g || ' minutes')::interval
from generate_series(210, 1, -1) as g;
select private.cleanup_notifications();
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000002'), 200,
  'a user is trimmed to the newest 200 rows');
select is((select count(*)::int from public.notifications
           where user_id = '60000000-0000-4000-8000-000000000002' and kind = 'comment.reply'
             and created_at < now() - interval '201 minutes'), 0,
  'the oldest rows, not the newest, are the ones trimmed');

select * from finish();
rollback;
