-- In-app notifications: comment replies and comments on your event (FR-NOTIF-5, #206).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('a0000000-0000-4000-8000-000000000001', 'submitter@test.local', '{"full_name": "Sam Submitter"}'),
  ('a0000000-0000-4000-8000-000000000002', 'author@test.local', '{"full_name": "Asha Author"}'),
  ('a0000000-0000-4000-8000-000000000003', 'replierb@test.local', '{"full_name": "Bob Replier"}'),
  ('a0000000-0000-4000-8000-000000000004', 'repliercc@test.local', '{"full_name": "Carol Replier"}'),
  ('a0000000-0000-4000-8000-000000000005', 'commenterw@test.local', '{"full_name": "Wendy Commenter"}');
update public.profiles set age_confirmed_at = now();  -- commenting needs it (age gate)

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, approved_at) values
  ('a1000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Comment Thread Meetup', 'An event for comment tests.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   'a0000000-0000-4000-8000-000000000001', now());

-- Top-level comment, by Asha ------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
insert into public.comments (event_id, body) values
  ('a1000000-0000-4000-8000-000000000001', 'First comment on this event.');
select id from public.comments where author_id = 'a0000000-0000-4000-8000-000000000002' \gset asha_
reset role;

select is((select count(*)::int from public.notifications where kind = 'comment.on_your_event'), 1,
  'a top-level comment notifies the event''s submitter');
select is((select user_id from public.notifications where kind = 'comment.on_your_event'),
  'a0000000-0000-4000-8000-000000000001', 'the submitter is the recipient, not the commenter');
select is((select params ->> 'name' from public.notifications where kind = 'comment.on_your_event'),
  'Asha Author', 'the notification names the commenter');

-- Self-comment: the submitter commenting on their own event notifies no one ---------------------
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
insert into public.comments (event_id, body) values
  ('a1000000-0000-4000-8000-000000000001', 'My own event, my own comment.');
reset role;
select is((select count(*)::int from public.notifications where kind = 'comment.on_your_event'), 1,
  'the submitter commenting on their own event still leaves exactly one row (no self-notification)');

-- Two replies to Asha's comment, from two different people: one unread row, count 2 ------------
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
insert into public.comments (event_id, parent_id, body) values
  ('a1000000-0000-4000-8000-000000000001', :'asha_id', 'Reply from Bob.');
reset role;

select is((select count(*)::int from public.notifications where kind = 'comment.reply'), 1,
  'the first reply leaves one row');
select is((select user_id from public.notifications where kind = 'comment.reply'),
  'a0000000-0000-4000-8000-000000000002', 'the parent comment''s author is the recipient');
select is((select count from public.notifications where kind = 'comment.reply'), 1, 'count starts at 1');

select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
insert into public.comments (event_id, parent_id, body) values
  ('a1000000-0000-4000-8000-000000000001', :'asha_id', 'Reply from Carol.');
reset role;

select is((select count(*)::int from public.notifications where kind = 'comment.reply'), 1,
  'a second reply coalesces into the same row, not a new one');
select is((select count from public.notifications where kind = 'comment.reply'), 2,
  'count bumps to 2');
select is((select params ->> 'name' from public.notifications where kind = 'comment.reply'),
  'Carol Replier', 'the name refreshes to the newest replier');

-- Self-reply: Asha replying to her own comment notifies no one ---------------------------------
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
insert into public.comments (event_id, parent_id, body) values
  ('a1000000-0000-4000-8000-000000000001', :'asha_id', 'Replying to myself.');
reset role;
select is((select count(*)::int from public.notifications where kind = 'comment.reply'), 1,
  'a self-reply does not bump count or add a row');
select is((select count from public.notifications where kind = 'comment.reply'), 2,
  'count is unchanged by the self-reply');

-- After the row is read, the next reply starts a new row (the dedupe only covers unread rows) --
update public.notifications set read_at = now() where kind = 'comment.reply';

select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
set local role authenticated;
insert into public.comments (event_id, parent_id, body) values
  ('a1000000-0000-4000-8000-000000000001', :'asha_id', 'Reply from Wendy, after the first batch was read.');
reset role;

select is((select count(*)::int from public.notifications where kind = 'comment.reply'), 2,
  'a reply after the previous notification was read starts a new row');
select is((select count(*)::int from public.notifications where kind = 'comment.reply' and read_at is null), 1,
  'exactly one of the two rows is unread');
select is((select count from public.notifications where kind = 'comment.reply' and read_at is null), 1,
  'the new row starts its own count at 1');

-- Hidden/deleted comments never notify (defensive: real inserts can''t arrive pre-hidden through
-- the app - `hidden` isn't a grantable column for `authenticated` - but the trigger checks it
-- anyway. Runs as postgres so the insert can set `hidden` at all; the claims GUC alone is enough
-- for the age-gate trigger and private.comments_notify() to still see a real author.
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
insert into public.comments (event_id, parent_id, body, hidden) values
  ('a1000000-0000-4000-8000-000000000001', :'asha_id', 'Pre-hidden reply.', true);
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from public.notifications where kind = 'comment.reply'), 2,
  'a comment that is already hidden at insert time notifies no one');

select * from finish();
rollback;
