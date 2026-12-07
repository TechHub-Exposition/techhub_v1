-- Reactions, comments and reports (FR-RX, FR-CMT, FR-VER-7, threat model P1).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}'),
  ('10000000-0000-4000-8000-000000000004', 'carol@test.local', '{"full_name": "Carol"}'),
  ('10000000-0000-4000-8000-000000000005', 'dave@test.local', '{"full_name": "Dave"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');
update public.profiles set verified = true where id = '10000000-0000-4000-8000-000000000002';
-- Reacting and commenting need age_confirmed_at set (age gates below); dave is left unconfirmed.
update public.profiles set age_confirmed_at = now()
  where id <> '10000000-0000-4000-8000-000000000005';

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, approved_at, cancelled_at) values
  ('30000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Alice Event', 'Approved event of verified alice.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000002', now(), null),
  ('30000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Bob Event', 'Approved event of unverified bob.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000003', now(), null),
  ('30000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Pending Event', 'A pending event nobody can react to.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'pending',
   '10000000-0000-4000-8000-000000000003', null, null),
  ('30000000-0000-4000-8000-000000000004', 'meetups', '{web}', 'Cancelled Event', 'A cancelled event without comments.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000003', now(), now()),
  ('30000000-0000-4000-8000-000000000005', 'meetups', '{web}', 'Long Ended Event', 'Ended over 30 days ago.',
   now() - interval '32 days', now() - interval '31 days', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000003', now(), null);

-- Reactions ---------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.reactions (event_id, kind) values ('30000000-0000-4000-8000-000000000001', 'interested') $$,
  '42501', 'forbidden', 'a user who has not confirmed their age cannot react (FR-RX age gate)');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, body) values ('30000000-0000-4000-8000-000000000001', 'Hi') $$,
  '42501', 'forbidden', 'a user who has not confirmed their age cannot comment (age gate)');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.reactions (event_id, kind) values ('30000000-0000-4000-8000-000000000001', 'interested') $$,
  'an age-confirmed user reacts (FR-RX age gate)');
select throws_ok($$ insert into public.reactions (event_id, kind) values ('30000000-0000-4000-8000-000000000001', 'going') $$,
  '23505', null, 'one reaction per user per event (FR-RX-2)');
select lives_ok($$ update public.reactions set kind = 'going' where event_id = '30000000-0000-4000-8000-000000000001' $$,
  'switching to Going leaves one row');
select throws_ok($$ insert into public.reactions (event_id, kind) values ('30000000-0000-4000-8000-000000000003', 'going') $$,
  'P0001', 'event_not_open', 'reacting to a pending event fails (FR-RX-5)');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
insert into public.reactions (event_id, kind) values ('30000000-0000-4000-8000-000000000001', 'interested');
select is((select count(*) from public.reactions)::int, 1, 'a user reads only their own reactions (FR-RX-3)');
reset role;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select throws_ok($$ select * from public.reactions $$, '42501', null, 'anon cannot read reactions');
select is((select interested || '/' || going from public.event_reaction_counts(array['30000000-0000-4000-8000-000000000001'::uuid])),
  '1/1', 'public counts come from the RPC');
select is((select count(*) from public.event_reaction_counts(array['30000000-0000-4000-8000-000000000003'::uuid]))::int, 0,
  'no counts for pending events');
reset role;

-- Comments ----------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.comments (event_id, body) values ('30000000-0000-4000-8000-000000000002', 'First!') $$,
  'user comments');
select throws_ok($$ insert into public.comments (event_id, body, author_id)
                    values ('30000000-0000-4000-8000-000000000002', 'Forged', '10000000-0000-4000-8000-000000000003') $$,
  '42501', null, 'author_id cannot be supplied');
select lives_ok($$ insert into public.comments (event_id, parent_id, body)
                   select event_id, id, 'A reply' from public.comments
                   where author_id = auth.uid() and parent_id is null $$,
  'user replies');
select throws_ok($$ insert into public.comments (event_id, parent_id, body)
                    select event_id, id, 'Too deep' from public.comments
                    where author_id = auth.uid() and parent_id is not null $$,
  '22023', 'invalid_parent', 'a reply to a reply fails (FR-CMT-1)');
select throws_ok($$ insert into public.comments (event_id, body) values ('30000000-0000-4000-8000-000000000005', 'Late') $$,
  'P0001', 'comments_closed', 'no comments more than 30 days after the event ends (FR-CMT-11)');
select throws_ok($$ select body from public.comments $$, '42501', null, 'comment bodies are not readable from the table');
select throws_ok($$ update public.comments set hidden = true $$, '42501', null, 'users cannot update hidden (FR-CMT-9)');
reset role;
select set_config('test.c1', (select id::text from public.comments where body = 'First!'), true);
select set_config('test.c2', (select id::text from public.comments where body = 'A reply'), true);

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.comments (event_id, body)
                   select '30000000-0000-4000-8000-000000000002', 'Comment ' || g from generate_series(1, 3) g $$,
  'three comments in 30 s');
select throws_ok($$ insert into public.comments (event_id, body) values ('30000000-0000-4000-8000-000000000002', 'Fourth') $$,
  'P0001', 'rate_limited', 'the fourth comment within 30 s fails (FR-CMT-5)');
select throws_ok($$ insert into public.comments (event_id, body) values ('30000000-0000-4000-8000-000000000004', 'Hi') $$,
  'P0001', null, 'no comments on cancelled events');
select throws_ok($$ insert into public.comments (event_id, body) values ('30000000-0000-4000-8000-000000000002', repeat('x', 2001)) $$,
  null, null, 'comments are at most 2,000 characters');
-- alice owns event 1, not event 2
select throws_ok($$ select public.hide_comment(current_setting('test.c1')::uuid) $$,
  '42501', 'forbidden', 'the owner of another event cannot hide this comment (FR-CMT-9)');
select is(public.can_moderate_event_comments('30000000-0000-4000-8000-000000000002'), false,
  'a non-owner, non-admin cannot moderate comments on it (FR-CMT-3, FR-CMT-9)');
reset role;

-- Fifty comments a day (SEC-7): carol already has 'First!' and the (soft-deleted) 'A reply', still
-- "recent" under this transaction's one frozen now() - back those two off first, or the very first
-- batch below would already count 3 recent comments (the pre-existing two plus one new) and reject
-- the third new row. Each batch of 3 is inserted as carol (the 30 s/3 cap allows no more per
-- statement, since every row here shares that same frozen now()), then backdated 2 hours by the
-- table owner so the next batch's 30 s window is clear; the backfilled rows double as report
-- targets below.
update public.comments set created_at = now() - interval '2 hours'
where author_id = '10000000-0000-4000-8000-000000000004';
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
do $$
declare
  i int;
begin
  for i in 1..16 loop
    execute 'set local role authenticated';
    insert into public.comments (event_id, body)
    select '30000000-0000-4000-8000-000000000002', 'Backfill ' || i || '-' || g
    from generate_series(1, 3) g;
    execute 'reset role';
    update public.comments set created_at = now() - interval '2 hours'
    where author_id = '10000000-0000-4000-8000-000000000004' and body like 'Backfill ' || i || '-%';
  end loop;
end $$;
set local role authenticated;
select throws_ok($$ insert into public.comments (event_id, body) values ('30000000-0000-4000-8000-000000000002', 'Fifty-first') $$,
  'P0001', 'rate_limited', 'the 51st comment in a day fails even outside the 30 s window (SEC-7)');
reset role;

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is(public.can_moderate_event_comments('30000000-0000-4000-8000-000000000002'), true,
  'the event owner can moderate comments on it (FR-CMT-3, FR-CMT-9)');
select lives_ok($$ select public.hide_comment(current_setting('test.c1')::uuid) $$, 'the event owner hides a comment');
select is((select is_organiser from public.list_comments('30000000-0000-4000-8000-000000000002') where id = current_setting('test.c1')::uuid),
  false, 'the commenter is not the organiser');
reset role;
select is((select count(*) from public.audit_log where action = 'comment.hidden'
           and target_id = current_setting('test.c1'))::int, 1, 'hiding is audited (FR-ADM-8)');

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.unhide_comment(current_setting('test.c1')::uuid) $$, 'the event owner unhides it again');
select lives_ok($$ select public.hide_comment(current_setting('test.c1')::uuid) $$, 're-hides it for the later tests');
reset role;
select is((select count(*) from public.audit_log where action = 'comment.hidden'
           and target_id = current_setting('test.c1'))::int, 2, 're-hiding is audited again (FR-ADM-8)');

select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select body from public.list_comments('30000000-0000-4000-8000-000000000002') where id = current_setting('test.c1')::uuid),
  null, 'a hidden comment''s body is blank for visitors');
select is((select body from public.list_comments('30000000-0000-4000-8000-000000000002') where id = current_setting('test.c2')::uuid),
  'A reply', 'replies stay visible');
select is((select count(*) from public.list_comments('30000000-0000-4000-8000-000000000003'))::int, 0,
  'no comments are listed for a pending event');
reset role;

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.delete_comment(gen_random_uuid()) $$, '42501', 'forbidden',
  'a user cannot delete a comment they did not write');
select lives_ok($$ select public.delete_comment(current_setting('test.c2')::uuid) $$, 'the author deletes their reply');
reset role;

-- Reports -----------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.reports (target_type, target_id, reason) values ('event', '30000000-0000-4000-8000-000000000001', 'scam') $$,
  'user reports an event');
select throws_ok($$ insert into public.reports (target_type, target_id, reason) values ('event', '30000000-0000-4000-8000-000000000001', 'spam') $$,
  '23505', null, 'one report per user per event');
select throws_ok($$ insert into public.reports (target_type, target_id, reason) values ('event', '30000000-0000-4000-8000-000000000002', 'other') $$,
  '23514', null, '"other" needs a note');
select throws_ok($$ insert into public.reports (target_type, target_id, reason, status) values ('event', '30000000-0000-4000-8000-000000000002', 'spam', 'dismissed') $$,
  '42501', null, 'reporters cannot set status');
select is((select priority from public.reports where target_id = '30000000-0000-4000-8000-000000000001'), 'high',
  'reports on verified events are high priority (FR-VER-7)');
select lives_ok($$ insert into public.reports (target_type, target_id, reason) values ('comment', current_setting('test.c1')::uuid, 'harassment') $$,
  'user reports a comment');
reset role;
-- ten event reports a day: fill the day with nine more on throwaway approved events
select set_config('request.jwt.claims', '', true);
insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status, submitted_by, slug)
select 'meetups', '{web}', 'Throwaway ' || g, 'Throwaway approved event for report limits.', now() + interval '3 days',
  now() + interval '3 days 1 hour', 'online', 'none', 'approved', '10000000-0000-4000-8000-000000000003', 'throwaway-' || g
from generate_series(1, 10) g;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.reports (target_type, target_id, reason)
                   select 'event', id, 'spam' from public.events where slug in
                   ('throwaway-1','throwaway-2','throwaway-3','throwaway-4','throwaway-5','throwaway-6','throwaway-7','throwaway-8','throwaway-9') $$,
  'ten event reports in a day');
select throws_ok($$ insert into public.reports (target_type, target_id, reason)
                    select 'event', id, 'spam' from public.events where slug = 'throwaway-10' $$,
  'P0001', 'rate_limited', 'the eleventh event report in a day fails');
select throws_ok($$ select public.resolve_report('comment', current_setting('test.c1')::uuid, 'dismiss') $$,
  '42501', 'forbidden', 'a non-admin cannot resolve reports');
reset role;
select is((select status from public.events where id = '30000000-0000-4000-8000-000000000001'), 'approved',
  'reports never unpublish automatically');

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.reports)::int, 0, 'users cannot read others'' reports');
reset role;

-- Twenty comment reports a day (SEC-7), distinct from the event limit above. Reuses 20 of carol's
-- backfilled comments (not deleted, so each is a valid report target) as 20 distinct targets, so a
-- single multi-row insert can reach the limit without any date backdating.
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
-- "body" is not in authenticated's select grant (comments bodies go through list_comments only);
-- filter on author_id/created_at, both of which are.
select lives_ok($$ insert into public.reports (target_type, target_id, reason)
                   select 'comment', id, 'harassment' from public.comments
                   where author_id = '10000000-0000-4000-8000-000000000004' and deleted_at is null
                   order by id limit 20 $$,
  'twenty comment reports in a day');
select throws_ok($$ insert into public.reports (target_type, target_id, reason)
                    select 'comment', id, 'harassment' from public.comments
                    where author_id = '10000000-0000-4000-8000-000000000004' and deleted_at is null
                    order by id offset 20 limit 1 $$,
  'P0001', 'rate_limited', 'the 21st comment report in a day fails (SEC-7)');
reset role;
-- Clean up so the later "no open comment reports remain" check still means what it says.
update public.reports set status = 'dismissed', resolved_at = now(),
  resolved_by = '10000000-0000-4000-8000-000000000001'
where reporter_id = '10000000-0000-4000-8000-000000000003' and target_type = 'comment';

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select is((select body from public.list_comments('30000000-0000-4000-8000-000000000002') where id = current_setting('test.c1')::uuid),
  'First!', 'admins see hidden bodies for moderation');
select is(public.can_moderate_event_comments('30000000-0000-4000-8000-000000000002'), true,
  'an admin can moderate comments on any event (FR-CMT-3, FR-CMT-9)');
select is(public.resolve_report('comment', current_setting('test.c1')::uuid, 'dismiss'), 1,
  'dismissing closes the open reports on the comment (FR-CMT-10)');
select is((select count(*) from public.reports where status = 'open' and target_type = 'comment')::int, 0, 'no open comment reports remain');
reset role;

select * from finish();
rollback;
