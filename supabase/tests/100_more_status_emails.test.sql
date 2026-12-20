-- More emails (FR-MAIL-7..10): page edit decisions, page roles, saved-event updates and the welcome
-- email queue rows in private.email_outbox with the right recipients and priority, and the sender
-- keeps room in the daily cap for status emails.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('16000000-0000-4000-8000-000000000001', 'admin2@test.local', '{"full_name": "Ada Staff"}'),
  ('16000000-0000-4000-8000-000000000002', 'olga2@test.local', '{"full_name": "Olga Owner"}'),
  ('16000000-0000-4000-8000-000000000003', 'pat2@test.local', '{"full_name": "Pat Pageadmin"}'),
  ('16000000-0000-4000-8000-000000000004', 'sam2@test.local', '{"full_name": "Sam Saver"}'),
  ('16000000-0000-4000-8000-000000000005', 'gia2@test.local', '{"full_name": "Gia Going"}'),
  ('16000000-0000-4000-8000-000000000006', 'nia2@test.local', '{"full_name": "Nia & Co <b>"}'),
  ('16000000-0000-4000-8000-000000000007', 'tom2@test.local', '{"full_name": "Tom Taker"}');
insert into public.user_roles (user_id, role) values ('16000000-0000-4000-8000-000000000001', 'admin');
update public.profiles set age_confirmed_at = now()
where id in ('16000000-0000-4000-8000-000000000004', '16000000-0000-4000-8000-000000000005');

insert into public.pages (id, handle, name, type, description, status, created_by, approved_at) values
  ('26000000-0000-4000-8000-000000000001', 'mail2_club', 'Mail Two Club', 'university_club',
   'Club page for more status email tests.', 'approved', '16000000-0000-4000-8000-000000000002', now());
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  host_page_id, submitted_by) values
  ('36000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Saved Meetup', 'An event that people saved for later.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000002'),
  ('36000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Soon Over Meetup', 'An event that ends soon after it starts.',
   now() + interval '5 days', now() + interval '5 days 2 hours', 'online', 'none', 'approved',
   '26000000-0000-4000-8000-000000000001', '16000000-0000-4000-8000-000000000002');
insert into public.reactions (user_id, event_id, kind) values
  ('16000000-0000-4000-8000-000000000004', '36000000-0000-4000-8000-000000000001', 'interested'),
  ('16000000-0000-4000-8000-000000000005', '36000000-0000-4000-8000-000000000001', 'going'),
  ('16000000-0000-4000-8000-000000000004', '36000000-0000-4000-8000-000000000002', 'going');

select is((select count(*)::int from private.email_outbox), 0, 'setup queues no email');
select is((select count(*)::int from private.event_public_start
           where event_id in ('36000000-0000-4000-8000-000000000001', '36000000-0000-4000-8000-000000000002')), 2,
  'a published event records the start time people see');
select ok((select relrowsecurity from pg_class where oid = 'private.event_public_start'::regclass),
  'event_public_start has RLS');
select ok(not has_table_privilege('authenticated', 'private.event_public_start', 'SELECT'),
  'authenticated cannot read event_public_start');
select ok(not has_function_privilege('authenticated',
  'private.queue_email(bigint, text, uuid, uuid, text, text, smallint, uuid, text, timestamptz)', 'EXECUTE'),
  'authenticated cannot queue email directly');

-- FR-MAIL-8: added as a page admin ---------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select public.add_page_member('26000000-0000-4000-8000-000000000001',
  (select '@' || handle from public.profiles where id = '16000000-0000-4000-8000-000000000003'), 'admin');
select public.add_page_member('26000000-0000-4000-8000-000000000001',
  (select '@' || handle from public.profiles where id = '16000000-0000-4000-8000-000000000003'), 'admin');
reset role;
select is((select count(*)::int from private.email_outbox where kind = 'page.member_added'), 1,
  'adding a page admin queues one email; adding them again queues nothing');
select ok((select recipient_id = '16000000-0000-4000-8000-000000000003'
             and subject = 'You are now an admin of Mail Two Club on Techhub'
             and body like 'Olga Owner (@%) added you as an admin of the page "Mail Two Club"%'
             and body like '%https://techhub.exposition.lk/p/mail2_club%' and priority = 0
           from private.email_outbox where kind = 'page.member_added'),
  'the page admin email goes to the new admin, names who added them and links the page');

-- FR-MAIL-7: page edit decisions ------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set name = 'Mail Two Society' where id = '26000000-0000-4000-8000-000000000001';
reset role;
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.approve_page_edit('26000000-0000-4000-8000-000000000001');
reset role;
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set name = 'Mail Two Guild' where id = '26000000-0000-4000-8000-000000000001';
reset role;
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.reject_page_edit('26000000-0000-4000-8000-000000000001', 'Name must match the club.');
reset role;

select ok((select recipient_id = '16000000-0000-4000-8000-000000000002'
             and subject = 'Your changes to Mail Two Society are live'
           from private.email_outbox where kind = 'page.edit_approved'),
  'an approved edit emails the owner with the new name');
select ok((select subject = 'Your changes to Mail Two Society were not approved'
             and body like '%Reason: Name must match the club.%' and body like '%/me/pages%'
           from private.email_outbox where kind = 'page.edit_rejected'),
  'a rejected edit emails the owner with the reason');
select is((select count(*)::int from private.email_outbox
           where kind like 'page.edit%' and recipient_id = '16000000-0000-4000-8000-000000000003'), 0,
  'page admins get no edit decision emails');

-- FR-MAIL-9: saved events -------------------------------------------------------------------------
-- An untrusted owner's date change goes back to review: nothing yet.
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.events set starts_at = starts_at + interval '1 day', ends_at = ends_at + interval '1 day'
where id = '36000000-0000-4000-8000-000000000001';
reset role;
select is((select status from public.events where id = '36000000-0000-4000-8000-000000000001'), 'pending',
  'the date change sends the event to review');
select is((select count(*)::int from private.email_outbox where kind like 'event.saved%'), 0,
  'savers hear nothing while the new date is in review');

-- Approved: savers hear about the new date.
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.approve_event('36000000-0000-4000-8000-000000000001');
reset role;
select is((select array_agg(recipient_id order by recipient_id) from private.email_outbox where kind = 'event.saved_rescheduled'),
  array['16000000-0000-4000-8000-000000000004', '16000000-0000-4000-8000-000000000005']::uuid[],
  'approving the new date emails everyone who marked the event');
select ok((select bool_and(priority = 1 and ref = '36000000-0000-4000-8000-000000000001'
                           and subject = 'Date changed: Saved Meetup' and body like '%(Sri Lanka time)%')
           from private.email_outbox where kind = 'event.saved_rescheduled'),
  'date change emails are priority 1 and point at the event');
select ok((select body like '%marked as Going%' from private.email_outbox
           where kind = 'event.saved_rescheduled' and recipient_id = '16000000-0000-4000-8000-000000000005'),
  'the email says which mark the person set');

-- A second change before sending updates the queued email instead of adding one.
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
update public.events set starts_at = starts_at + interval '2 hours', ends_at = ends_at + interval '2 hours'
where id = '36000000-0000-4000-8000-000000000001';
reset role;
select is((select count(*)::int from private.email_outbox where kind = 'event.saved_rescheduled'), 2,
  'a second date change keeps one email per person');
select ok((select body like '%' || private.email_when((select starts_at from public.events
             where id = '36000000-0000-4000-8000-000000000001')) || '%'
           from private.email_outbox where kind = 'event.saved_rescheduled'
             and recipient_id = '16000000-0000-4000-8000-000000000004'),
  'the queued email carries the latest date');

-- Canceled: savers hear once more, and the queued date emails are dropped.
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select public.cancel_event('36000000-0000-4000-8000-000000000001');
reset role;
select is((select count(*)::int from private.email_outbox where kind = 'event.saved_cancelled'), 2,
  'canceling emails everyone who marked the event');
select is((select subject from private.email_outbox where kind = 'event.saved_cancelled' limit 1),
  'Canceled: Saved Meetup', 'cancel subject names the event');
select is((select count(*)::int from private.email_outbox where kind = 'event.saved_rescheduled' and status = 'queued'), 0,
  'queued date change emails are dropped once the event is canceled');

-- An event that has already ended sends nothing.
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
update public.events set starts_at = now() - interval '3 hours', ends_at = now() - interval '1 hour'
where id = '36000000-0000-4000-8000-000000000002';
reset role;
select is((select count(*)::int from private.email_outbox where ref = '36000000-0000-4000-8000-000000000002'), 0,
  'a date change on an ended event emails nobody');

-- FR-MAIL-8: ownership ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.admin_reassign_page_owner('26000000-0000-4000-8000-000000000001',
  '16000000-0000-4000-8000-000000000002', '16000000-0000-4000-8000-000000000007', 'Committee changed.');
reset role;
select ok((select recipient_id = '16000000-0000-4000-8000-000000000007'
             and subject = 'You are now an owner of Mail Two Society on Techhub'
             and body like '%was transferred to you%' and body not like '%Committee changed%'
           from private.email_outbox where kind = 'page.owner_changed'),
  'an admin reassign emails the new owner, without the admin''s reason');

-- The new owner offers it back; accepting it yourself sends no email.
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000007", "role": "authenticated"}', true);
set local role authenticated;
select public.start_transfer('page', '26000000-0000-4000-8000-000000000001',
  (select handle from public.profiles where id = '16000000-0000-4000-8000-000000000002'));
reset role;
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select public.respond_transfer((select id from public.ownership_transfers
  where to_user = '16000000-0000-4000-8000-000000000002' and status = 'open'), true);
reset role;
select is((select count(*)::int from private.email_outbox where kind = 'page.owner_changed'), 1,
  'accepting a transfer yourself sends no email');

-- FR-MAIL-10: welcome ------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "16000000-0000-4000-8000-000000000006", "role": "authenticated"}', true);
set local role authenticated;
update public.profiles set onboarded_at = now() where id = '16000000-0000-4000-8000-000000000006';
update public.profiles set bio = 'Hello.' where id = '16000000-0000-4000-8000-000000000006';
reset role;
select is((select count(*)::int from private.email_outbox where kind = 'welcome'), 1,
  'finishing onboarding queues one welcome email');
select ok((select recipient_id = '16000000-0000-4000-8000-000000000006' and priority = 2
             and expires_at > now() + interval '2 days' and audit_id is null
             and subject = 'Welcome to Techhub, Nia & Co <b>'
             and html like '%Welcome to Techhub, Nia &amp; Co &lt;b&gt;</h1>%'
             and html not like '%<b>%' and body like '%https://techhub.exposition.lk/explore%'
           from private.email_outbox where kind = 'welcome'),
  'the welcome email is low priority, expires, and escapes the name in HTML');

-- Sender: priority order and the reserve ----------------------------------------------------------
select vault.create_secret('re_test_key', 'resend_api_key');
-- 5 status emails (member added, edit approved, edit rejected, event re-approved, owner changed),
-- 2 cancel, 1 welcome.
select is((select count(*)::int from private.email_outbox where status = 'queued' and priority = 0), 5,
  'five status emails are queued');
select is(private.send_queued_emails(p_batch => 50, p_daily_cap => 7, p_reserve => 2), 5,
  'with room for 7 and 2 reserved, only the 5 status emails go');
select is((select count(*)::int from private.email_outbox where status = 'sending' and priority > 0), 0,
  'saved-event and welcome emails wait while the reserve is reached');
select ok(exists (select 1 from net.http_request_queue q
                  join private.email_outbox o on o.request_id = q.id
                  where o.kind = 'page.member_added'
                    and not (convert_from(q.body, 'utf8')::jsonb ? 'html')),
  'plain status emails post no html field');

select is(private.send_queued_emails(p_batch => 50, p_daily_cap => 20, p_reserve => 2), 3,
  'with more room the lower priorities go, cancel emails before welcome');
select ok(exists (select 1 from net.http_request_queue q
                  join private.email_outbox o on o.request_id = q.id
                  where o.kind = 'welcome'
                    and convert_from(q.body, 'utf8')::jsonb ->> 'html' like '<!DOCTYPE html>%'),
  'the welcome email posts its HTML part');

-- Expiry
select private.queue_email(null, 'welcome', '16000000-0000-4000-8000-000000000004', null, 'Old welcome',
  'Old', 2::smallint, null, null, now() - interval '1 minute');
select private.send_queued_emails(p_batch => 0);
select is((select status || ' ' || last_error from private.email_outbox where subject = 'Old welcome'),
  'skipped expired', 'an expired welcome email is dropped');

select * from finish();
rollback;
