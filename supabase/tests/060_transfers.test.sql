-- Ownership transfers (FR-SUB-11..12, FR-PAGE-4, FR-VER-4, threat model "transfer hijack").
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}'),
  ('10000000-0000-4000-8000-000000000004', 'carol@test.local', '{"full_name": "Carol"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');
update public.profiles set handle = 'alice_t' where id = '10000000-0000-4000-8000-000000000002';
update public.profiles set handle = 'bob_t' where id = '10000000-0000-4000-8000-000000000003';
update public.profiles set handle = 'carol_t' where id = '10000000-0000-4000-8000-000000000004';

insert into public.pages (id, handle, name, type, description, status, created_by, verified, approved_at) values
  ('20000000-0000-4000-8000-000000000001', 'club_t', 'Club', 'university_club', 'Verified club page.',
   'approved', '10000000-0000-4000-8000-000000000002', true, now());
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  host_page_id, submitted_by, approved_at) values
  ('30000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Alice Event', 'Event owned by alice for transfer.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved', null,
   '10000000-0000-4000-8000-000000000002', now()),
  ('30000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Club Event', 'Event hosted on the club page.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', now());

-- non-owner
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.start_transfer('event', '30000000-0000-4000-8000-000000000001', 'bob_t') $$,
  '42501', 'forbidden', 'a non-owner cannot start a transfer');
reset role;

-- owner offers the event to bob
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.start_transfer('event', '30000000-0000-4000-8000-000000000001', 'nobody_here') $$,
  'P0002', 'not_found', 'unknown recipient handle');
select lives_ok($$ select public.start_transfer('event', '30000000-0000-4000-8000-000000000001', '@bob_t') $$,
  'owner starts a transfer');
select throws_ok($$ select public.start_transfer('event', '30000000-0000-4000-8000-000000000001', 'carol_t') $$,
  '23505', 'transfer_already_open', 'one open transfer per event');
reset role;
select is((select submitted_by from public.events where id = '30000000-0000-4000-8000-000000000001'),
  '10000000-0000-4000-8000-000000000002'::uuid, 'ownership does not change before acceptance');

-- the wrong user tries to accept
select set_config('test.transfer_id',
  (select id::text from public.ownership_transfers where target_id = '30000000-0000-4000-8000-000000000001'), true);
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.ownership_transfers)::int, 0, 'a third user cannot see the transfer');
select throws_ok($$ select public.respond_transfer(current_setting('test.transfer_id')::uuid, true) $$,
  '42501', 'forbidden', 'only the named recipient can accept');
reset role;

-- recipient accepts
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is((select target_label from public.ownership_transfers), 'Alice Event', 'the recipient sees what is offered');
select is(public.respond_transfer((select id from public.ownership_transfers limit 1), true), 'accepted',
  'the recipient accepts');
update public.events set summary = 'Bob now edits this event after the transfer.' where id = '30000000-0000-4000-8000-000000000001';
reset role;
select is((select submitted_by from public.events where id = '30000000-0000-4000-8000-000000000001'),
  '10000000-0000-4000-8000-000000000003'::uuid, 'ownership moves on acceptance');
select is((select summary from public.events where id = '30000000-0000-4000-8000-000000000001'),
  'Bob now edits this event after the transfer.', 'the new owner can edit');
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.events set summary = 'Alice should no longer be able to edit.' where id = '30000000-0000-4000-8000-000000000001';
reset role;
select is((select summary from public.events where id = '30000000-0000-4000-8000-000000000001'),
  'Bob now edits this event after the transfer.', 'the old owner cannot edit after acceptance');
select is((select count(*) from public.audit_log where action in ('transfer.started', 'transfer.accepted', 'event.owner_changed')
           and (target_id = '30000000-0000-4000-8000-000000000001'
                or target_id = (select id::text from public.ownership_transfers limit 1)))::int, 3,
  'every step is audited');

-- expiry
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.start_transfer('event', '30000000-0000-4000-8000-000000000001', 'carol_t') $$,
  'bob offers the event to carol');
reset role;
update public.ownership_transfers set expires_at = now() - interval '1 minute'
  where target_id = '30000000-0000-4000-8000-000000000001' and status = 'open';
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok(format($$ select public.respond_transfer(%L, true) $$,
  (select id from public.ownership_transfers where status = 'open')),
  'P0001', 'transfer_expired', 'an expired transfer cannot be accepted');
reset role;
select is((select submitted_by from public.events where id = '30000000-0000-4000-8000-000000000001'),
  '10000000-0000-4000-8000-000000000003'::uuid, 'ownership is unchanged after an expired offer');

-- cancel
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.start_transfer('event', '30000000-0000-4000-8000-000000000001', 'carol_t') $$,
  'a new offer replaces the expired one');
select lives_ok($$ select public.cancel_transfer((select id from public.ownership_transfers where status = 'open')) $$,
  'the sender cancels');
reset role;

-- page transfer clears verification and moves the page's events (FR-PAGE-4, FR-VER-4)
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.start_transfer('page', '20000000-0000-4000-8000-000000000001', 'carol_t') $$,
  'page owner offers the page');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select is(public.respond_transfer((select id from public.ownership_transfers where status = 'open'), true), 'accepted',
  'the new committee accepts the page');
update public.events set summary = 'Carol now edits the club event as page owner.' where id = '30000000-0000-4000-8000-000000000002';
insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id)
values ('meetups', '{web}', 'Carol Club Event', 'First event of the new committee on the page.',
  now() + interval '5 days', now() + interval '5 days 1 hour', 'online', 'none', '20000000-0000-4000-8000-000000000001');
reset role;
select is((select verified || '/' || reconfirm_verification from public.pages where id = '20000000-0000-4000-8000-000000000001'),
  'false/true', 'a page transfer clears verification and queues re-confirmation');
select is((select status from public.events where title = 'Carol Club Event'), 'pending',
  'the new owner''s next event goes to review');
select is((select summary from public.events where id = '30000000-0000-4000-8000-000000000002'),
  'Carol now edits the club event as page owner.', 'the new page owner edits the page''s events');
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.events where id = '30000000-0000-4000-8000-000000000002' and submitted_by = auth.uid())::int, 0,
  'the old page owner no longer owns the page''s events');
reset role;

-- assisted transfer (FR-SUB-12)
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.admin_transfer('event', '30000000-0000-4000-8000-000000000001',
                      '10000000-0000-4000-8000-000000000003', 'self') $$,
  '42501', 'forbidden', 'a non-admin cannot use admin_transfer');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.admin_transfer('page', '20000000-0000-4000-8000-000000000001',
                      '10000000-0000-4000-8000-000000000002', '') $$,
  '22023', 'reason_required', 'admin_transfer needs a reason');
select lives_ok($$ select public.admin_transfer('page', '20000000-0000-4000-8000-000000000001',
                     '10000000-0000-4000-8000-000000000002', 'Request from the club''s official email') $$,
  'admin transfers with a reason');
reset role;
select is((select user_id from public.page_members where page_id = '20000000-0000-4000-8000-000000000001' and role = 'owner'),
  '10000000-0000-4000-8000-000000000002'::uuid, 'the assisted transfer applied');
select is((select reason from public.audit_log where action = 'transfer.assisted'),
  'Request from the club''s official email', 'the assisted transfer is audited with its reason');
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select is((select reason from public.ownership_transfers where assisted), 'Request from the club''s official email',
  'the previous owner sees the reason');
reset role;

select * from finish();
rollback;
