-- Status emails (FR-MAIL-1..6, DR-31): admin decisions queue one email per recipient in
-- private.email_outbox; nobody else can read or write the outbox; the sender is a no-op without
-- a Resend key and posts through pg_net with one.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('15000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('15000000-0000-4000-8000-000000000002', 'olga@test.local', '{"full_name": "Olga Owner"}'),
  ('15000000-0000-4000-8000-000000000003', 'otto@test.local', '{"full_name": "Otto Coowner"}'),
  ('15000000-0000-4000-8000-000000000004', 'sam@test.local', '{"full_name": "Sam Student"}'),
  ('15000000-0000-4000-8000-000000000005', 'gone@test.local', '{"full_name": "Gone User"}');
insert into public.user_roles (user_id, role) values ('15000000-0000-4000-8000-000000000001', 'admin');
update public.profiles set deleted_at = now() where id = '15000000-0000-4000-8000-000000000005';

insert into public.pages (id, handle, name, type, description, status, created_by) values
  ('25000000-0000-4000-8000-000000000001', 'mail_club', 'Mail Club', 'university_club',
   'Club page for status email tests.', 'pending', '15000000-0000-4000-8000-000000000002'),
  ('25000000-0000-4000-8000-000000000002', 'admin_club', 'Admin Club', 'university_club',
   'A page the admin owns.', 'pending', '15000000-0000-4000-8000-000000000001');
insert into public.page_members (page_id, user_id, role, added_by) values
  ('25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000003', 'owner',
   '15000000-0000-4000-8000-000000000002')
on conflict (page_id, user_id) do update set role = 'owner';
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  host_page_id, submitted_by) values
  ('35000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Mail Meetup One', 'First event for email tests.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'pending',
   '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000004'),
  ('35000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Mail Meetup Two', 'Second event for email tests.',
   now() + interval '11 days', now() + interval '11 days 2 hours', 'online', 'none', 'approved',
   '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000004'),
  ('35000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Mail Meetup Three', 'Third event for email tests.',
   now() + interval '12 days', now() + interval '12 days 2 hours', 'online', 'none', 'approved',
   '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000004'),
  ('35000000-0000-4000-8000-000000000004', 'meetups', '{web}', 'Gone User Meetup', 'Event by a deleted account.',
   now() + interval '12 days', now() + interval '12 days 2 hours', 'online', 'none', 'pending',
   '25000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000005');
insert into public.organiser_requests (id, user_id, org_name, org_role) values
  ('45000000-0000-4000-8000-000000000001', '15000000-0000-4000-8000-000000000004', 'Sam Society', 'President');

-- Setup ran without a JWT, so nothing is queued yet.
select is((select count(*)::int from private.email_outbox), 0, 'system changes queue no email');

-- The outbox is closed to API roles ----------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'private.email_outbox'::regclass),
  'email_outbox has RLS');
select ok(not has_table_privilege('authenticated', 'private.email_outbox', 'SELECT'),
  'authenticated cannot read the outbox');
select ok(not has_table_privilege('anon', 'private.email_outbox', 'SELECT'), 'anon cannot read the outbox');
select ok(not has_table_privilege('authenticated', 'private.email_outbox', 'INSERT'),
  'authenticated cannot queue email');
select ok(not has_function_privilege('authenticated', 'private.send_queued_emails(integer, integer, integer)', 'EXECUTE'),
  'authenticated cannot run the sender');
select ok(not has_function_privilege('anon', 'private.send_queued_emails(integer, integer, integer)', 'EXECUTE'),
  'anon cannot run the sender');
select is((select count(*)::int from cron.job where jobname = 'send-status-emails'), 1,
  'the sender is scheduled with pg_cron');

-- Admin decisions ------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "15000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.approve_page('25000000-0000-4000-8000-000000000001');
select public.approve_page('25000000-0000-4000-8000-000000000002');
select public.reject_event('35000000-0000-4000-8000-000000000001', 'Please add the venue.');
select public.reject_event('35000000-0000-4000-8000-000000000004', 'Missing details.');
select public.unpublish_all('page', '25000000-0000-4000-8000-000000000001', 'Duplicate listings.');
select public.resolve_organiser_request('45000000-0000-4000-8000-000000000001', 'decline', 'Need a club link.');
select public.set_verified('profile', '15000000-0000-4000-8000-000000000004', true, 'Known organiser');
reset role;

select is(
  (select array_agg(recipient_id order by recipient_id) from private.email_outbox where kind = 'page.approved'),
  array['15000000-0000-4000-8000-000000000002', '15000000-0000-4000-8000-000000000003']::uuid[],
  'page approval emails every owner of the page, and not the admin for their own page');
select is((select subject from private.email_outbox where kind = 'event.rejected'),
  'Your event Mail Meetup One was not approved', 'event rejection subject names the event');
select ok((select body like '%Reason: Please add the venue.%' and body like '%https://techhub.exposition.lk/me/submissions%'
           from private.email_outbox where kind = 'event.rejected'),
  'event rejection body carries the reason and a link');
select is((select count(*)::int from private.email_outbox
           where recipient_id = '15000000-0000-4000-8000-000000000005'), 0,
  'deleted accounts get no email');
select is((select count(*)::int from private.email_outbox where kind = 'event.unpublished'), 1,
  'unpublish_all sends one email per person, not one per event');
select is((select subject from private.email_outbox where kind = 'event.unpublished'),
  'Some of your events were unpublished', 'the merged unpublish email uses the plural wording');
select ok((select body like '%Reason: Need a club link.%' from private.email_outbox
           where kind = 'organiser_request.declined'),
  'organiser decline email carries the reason');
select ok((select body like '%2-step verification%' and body not like '%Known organiser%'
           from private.email_outbox where kind = 'profile.verified'),
  'verification email asks for 2-step verification (FR-VER-8) and leaves out the admin''s note');
select is((select count(*)::int from private.email_outbox where status <> 'queued'), 0, 'everything starts queued');
select is((select count(*)::int from private.email_outbox where subject ~ '[[:cntrl:]]'), 0,
  'subjects have no control characters');

-- A page owner's own edits send nothing ---------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "15000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set description = 'Updated description by the owner.'
where id = '25000000-0000-4000-8000-000000000001';
reset role;
select is((select count(*)::int from private.email_outbox), 6, 'non-admin changes queue no email');

-- Sender ---------------------------------------------------------------------------------------------
select is(private.send_queued_emails(), 0, 'without a Resend key nothing is posted');
select is((select count(*)::int from private.email_outbox where status = 'queued'), 6, 'emails stay queued');

select vault.create_secret('re_test_key', 'resend_api_key');
select is(private.send_queued_emails(p_batch => 20, p_daily_cap => 4), 4, 'with a key, posts up to the daily cap');
select is((select count(*)::int from private.email_outbox where status = 'sending' and request_id is not null), 4,
  'posted emails are marked sending with a pg_net request id');
select ok(exists (select 1 from net.http_request_queue q
                  join private.email_outbox o on o.request_id = q.id
                  where q.url = 'https://api.resend.com/emails'
                    and q.headers ->> 'Authorization' = 'Bearer re_test_key'
                    and convert_from(q.body, 'utf8')::jsonb -> 'to' ->> 0 like '%@test.local'),
  'the request goes to Resend with the key and the recipient''s address');
select is(private.send_queued_emails(p_batch => 20, p_daily_cap => 4), 0,
  'in-flight emails count against the daily cap');

-- Settle responses: one success, one hard failure, one retryable failure.
insert into net._http_response (id, status_code, content, created)
select request_id,
       case row_number() over (order by id) when 1 then 200 when 2 then 422 else 503 end,
       '{}', now()
from private.email_outbox where status = 'sending' order by id limit 3;
select private.send_queued_emails(p_batch => 0);
select is((select count(*)::int from private.email_outbox where status = 'sent' and sent_at is not null), 1,
  'a 2xx response marks the email sent');
select is((select count(*)::int from private.email_outbox where status = 'failed'), 1,
  'a 4xx response fails at once');
select is((select count(*)::int from private.email_outbox where status = 'queued' and attempts = 1), 1,
  'a 5xx response is retried');

select * from finish();
rollback;
