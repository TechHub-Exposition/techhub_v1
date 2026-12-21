-- In-app notifications: admin decisions, page roles and ownership transfers (FR-NOTIF-2, #201).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('70000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('70000000-0000-4000-8000-000000000002', 'olga@test.local', '{"full_name": "Olga Owner"}'),
  ('70000000-0000-4000-8000-000000000003', 'otto@test.local', '{"full_name": "Otto Coowner"}'),
  ('70000000-0000-4000-8000-000000000004', 'sam@test.local', '{"full_name": "Sam Student"}'),
  ('70000000-0000-4000-8000-000000000005', 'gone@test.local', '{"full_name": "Gone User"}'),
  ('70000000-0000-4000-8000-000000000006', 'rex@test.local', '{"full_name": "Rex Recipient"}'),
  ('70000000-0000-4000-8000-000000000007', 'frank@test.local', '{"full_name": "Frank Fromowner"}');
insert into public.user_roles (user_id, role) values ('70000000-0000-4000-8000-000000000001', 'admin');
update public.profiles set deleted_at = now() where id = '70000000-0000-4000-8000-000000000005';
update public.profiles set handle = 'sam_notif' where id = '70000000-0000-4000-8000-000000000004';
update public.profiles set handle = 'rex_notif' where id = '70000000-0000-4000-8000-000000000006';

insert into public.pages (id, handle, name, type, description, status, created_by) values
  ('71000000-0000-4000-8000-000000000001', 'notif_club', 'Notif Club', 'university_club',
   'Club page for notification tests.', 'pending', '70000000-0000-4000-8000-000000000002');
insert into public.page_members (page_id, user_id, role, added_by) values
  ('71000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002', 'owner',
   '70000000-0000-4000-8000-000000000001')
on conflict (page_id, user_id) do update set role = 'owner';
insert into public.page_members (page_id, user_id, role, added_by) values
  ('71000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000003', 'owner',
   '70000000-0000-4000-8000-000000000002')
on conflict (page_id, user_id) do update set role = 'owner';

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  host_page_id, submitted_by) values
  ('72000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Notif Meetup One', 'First event for notif tests.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'pending',
   '71000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000004'),
  ('72000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Notif Meetup Two', 'Second event for notif tests.',
   now() + interval '11 days', now() + interval '11 days 2 hours', 'online', 'none', 'approved',
   '71000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000004'),
  ('72000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Notif Meetup Three', 'Third event for notif tests.',
   now() + interval '12 days', now() + interval '12 days 2 hours', 'online', 'none', 'approved',
   '71000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000004'),
  ('72000000-0000-4000-8000-000000000004', 'meetups', '{web}', 'Gone User Meetup', 'Event by a deleted account.',
   now() + interval '12 days', now() + interval '12 days 2 hours', 'online', 'none', 'pending',
   '71000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000005');
insert into public.organiser_requests (id, user_id, org_name, org_role) values
  ('73000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000004', 'Sam Society', 'President');

-- Setup ran without a JWT, so nothing is queued yet.
select is((select count(*)::int from public.notifications), 0, 'system changes queue no notification');

-- Admin decisions (FR-MAIL-1-shaped kinds) ------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.approve_page('71000000-0000-4000-8000-000000000001');
select public.reject_event('72000000-0000-4000-8000-000000000001', 'Please add the venue.');
select public.reject_event('72000000-0000-4000-8000-000000000004', 'Missing details.');
select public.unpublish_all('page', '71000000-0000-4000-8000-000000000001', 'Duplicate listings.');
select public.resolve_organiser_request('73000000-0000-4000-8000-000000000001', 'decline', 'Need a club link.');
select public.set_verified('profile', '70000000-0000-4000-8000-000000000004', true, 'Known organiser');
reset role;

select is(
  (select array_agg(user_id order by user_id) from public.notifications where kind = 'page.approved'),
  array['70000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000003']::uuid[],
  'page approval notifies every owner of the page, one row each');
select is((select params ->> 'reason' from public.notifications
           where kind = 'event.rejected' and user_id = '70000000-0000-4000-8000-000000000004'),
  'Please add the venue.', 'event rejection notification carries the reason');
select is((select count(*)::int from public.notifications
           where user_id = '70000000-0000-4000-8000-000000000005'), 0,
  'a deleted account gets no notification (Gone User''s event was rejected too)');
select is((select count(*)::int from public.notifications where kind = 'event.unpublished'), 1,
  'unpublish_all notifies one row per person, not one per event');

select is((select count(*)::int from public.notifications
           where kind in ('event.rejected', 'event.unpublished') and link is distinct from '/me/submissions'), 0,
  'rejected and unpublished events link to /me/submissions, not their no-longer-public /e/ page');
select is((select count(*)::int from public.notifications
           where kind = 'organiser_request.declined' and params ->> 'reason' = 'Need a club link.'), 1,
  'organiser decline notification carries the reason');
select is((select count(*)::int from public.notifications
           where kind = 'profile.verified' and user_id = '70000000-0000-4000-8000-000000000001'), 0,
  'the admin gets no notification for their own decision');

-- Admin notes never leak into a notification (FR-NOTIF-9) -----------------------------------------
select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.set_admin_note('72000000-0000-4000-8000-000000000002', 'Watch this submitter closely.');
select public.reject_event('72000000-0000-4000-8000-000000000002', 'Needs a capacity limit.');
reset role;
select is(
  (select count(*)::int from public.notifications, jsonb_each_text(params) kv
   where kind = 'event.rejected' and user_id = '70000000-0000-4000-8000-000000000004'
     and kv.value like '%Watch this submitter%'),
  0, 'the admin-only note never appears anywhere in the notification''s params');

-- A non-admin edit queues no notification (page.edit_approved/rejected are the owner's own action
-- that they then propose; it's the admin's later decision on it that notifies) ------------------
select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set name = 'Notif Club Renamed' where id = '71000000-0000-4000-8000-000000000001';
reset role;
select is((select proposed from public.page_review where page_id = '71000000-0000-4000-8000-000000000001') is not null,
  true, 'the owner''s rename queued a proposal, not a live change');
select is((select count(*)::int from public.notifications where kind in ('page.edit_approved', 'page.edit_rejected')), 0,
  'proposing an edit (a non-admin, non-decision action) queues no notification yet');

select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.approve_page_edit('71000000-0000-4000-8000-000000000001');
reset role;
select is(
  (select array_agg(user_id order by user_id) from public.notifications where kind = 'page.edit_approved'),
  array['70000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000003']::uuid[],
  'approving a proposed edit notifies every owner of the page');

-- page.member_added: only when added as an admin, not an owner --------------------------------
select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select public.add_page_member('71000000-0000-4000-8000-000000000001', 'sam_notif', 'admin');
reset role;
select is((select count(*)::int from public.notifications
           where kind = 'page.member_added' and user_id = '70000000-0000-4000-8000-000000000004'), 1,
  'being added as a page admin notifies the new admin');

select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.add_page_member('71000000-0000-4000-8000-000000000001', 'rex_notif', 'owner');
reset role;
select is((select count(*)::int from public.notifications
           where kind = 'page.member_added' and user_id = '70000000-0000-4000-8000-000000000006'), 0,
  'being added as an owner (not an admin) queues no page.member_added notification');

select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.add_page_member('71000000-0000-4000-8000-000000000001', 'rex_notif', 'admin');
reset role;
select is((select count(*)::int from public.notifications
           where kind = 'page.member_added' and user_id = '70000000-0000-4000-8000-000000000006'), 0,
  'an owner demoted to admin was not "added": no page.member_added notification');

-- transfer.started / .accepted / .declined: events and pages --------------------------------------
select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select public.start_transfer('event', '72000000-0000-4000-8000-000000000002', 'rex_notif');
reset role;
select is((select count(*)::int from public.notifications
           where kind = 'transfer.started' and user_id = '70000000-0000-4000-8000-000000000006'
             and link = '/me/submissions'), 1,
  'starting an event transfer notifies the recipient, linking to /me/submissions');

select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000006", "role": "authenticated"}', true);
set local role authenticated;
select id from public.ownership_transfers
where target_id = '72000000-0000-4000-8000-000000000002' and status = 'open' \gset evt_
select public.respond_transfer(:'evt_id', true);
reset role;
select is((select count(*)::int from public.notifications
           where kind = 'transfer.accepted' and user_id = '70000000-0000-4000-8000-000000000004'), 1,
  'accepting an event transfer notifies the sender');

select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select public.start_transfer('page', '71000000-0000-4000-8000-000000000001', 'rex_notif');
reset role;
select is((select count(*)::int from public.notifications
           where kind = 'transfer.started' and user_id = '70000000-0000-4000-8000-000000000006'
             and link = '/me/pages'), 1,
  'starting a page transfer notifies the recipient, linking to /me/pages');

select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000006", "role": "authenticated"}', true);
set local role authenticated;
select id from public.ownership_transfers
where target_id = '71000000-0000-4000-8000-000000000001' and status = 'open' \gset pg_
select public.respond_transfer(:'pg_id', false);
reset role;
select is((select count(*)::int from public.notifications
           where kind = 'transfer.declined' and user_id = '70000000-0000-4000-8000-000000000002'), 1,
  'declining a page transfer notifies the sender');

-- The ordinary self-service accept above must not ALSO fire a page.owner_changed notification
-- (it already notified both sides via transfer.started/transfer.accepted).
select is((select count(*)::int from public.notifications where kind = 'page.owner_changed'), 0,
  'a normal self-service transfer does not duplicate-notify through page.owner_changed');

-- page.owner_changed: admin_reassign_page_owner notifies both sides with the real reason ----------
select set_config('request.jwt.claims', '', true);  -- auth.uid() null: insert as system, like a migration
insert into public.pages (id, handle, name, type, description, status, created_by) values
  ('71000000-0000-4000-8000-000000000002', 'reassign_club', 'Reassign Club', 'university_club',
   'Club page for the reassignment test.', 'approved', '70000000-0000-4000-8000-000000000007');
insert into public.page_members (page_id, user_id, role, added_by) values
  ('71000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000007', 'owner',
   '70000000-0000-4000-8000-000000000001')
on conflict (page_id, user_id) do update set role = 'owner';

select set_config('request.jwt.claims', '{"sub": "70000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.admin_reassign_page_owner('71000000-0000-4000-8000-000000000002',
  '70000000-0000-4000-8000-000000000007', '70000000-0000-4000-8000-000000000006',
  'The committee left without handing over; confirmed over email.');
reset role;
select is((select params ->> 'reason' from public.notifications
           where kind = 'page.owner_changed' and user_id = '70000000-0000-4000-8000-000000000006'),
  'The committee left without handing over; confirmed over email.',
  'the new owner is notified of the reassignment, with the reason');
select is((select params ->> 'reason' from public.notifications
           where kind = 'page.owner_changed' and user_id = '70000000-0000-4000-8000-000000000007'),
  'The committee left without handing over; confirmed over email.',
  'the replaced owner is notified too, with the same reason');

select * from finish();
rollback;
