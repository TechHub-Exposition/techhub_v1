-- Limits for page admin messages, notifications and role alerts (20261226050000).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('17000000-0000-4000-8000-000000000001', 'admin7@test.local', '{"full_name": "Ada Staff"}'),
  ('17000000-0000-4000-8000-000000000002', 'olga7@test.local', '{"full_name": "Olga Owner"}'),
  ('17000000-0000-4000-8000-000000000003', 'pat7@test.local', '{"full_name": "Pat Pageadmin"}'),
  ('17000000-0000-4000-8000-000000000004', 'ron7@test.local', '{"full_name": "Ron Requester"}');
insert into public.user_roles (user_id, role) values
  ('17000000-0000-4000-8000-000000000001', 'admin'), ('17000000-0000-4000-8000-000000000002', 'organiser');
update public.profiles set handle = 'pat_seven' where id = '17000000-0000-4000-8000-000000000003';
update public.profiles set age_confirmed_at = now() where id = '17000000-0000-4000-8000-000000000003';

create function pg_temp.act_as(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_id is null then '' else jsonb_build_object('sub', p_id, 'role', 'authenticated')::text end, true);
$$;
create view pg_temp.told as
  select (select count(*) from private.email_outbox
          where kind = 'page.member_added' and recipient_id = '17000000-0000-4000-8000-000000000003')::int as emails,
         (select count(*) from public.notifications
          where kind = 'page.member_added' and user_id = '17000000-0000-4000-8000-000000000003')::int as notes;

select ok((select relrowsecurity from pg_class where oid = 'private.page_admin_told'::regclass),
  'page_admin_told has RLS');
select ok(not has_table_privilege('authenticated', 'private.page_admin_told', 'SELECT'),
  'authenticated cannot read page_admin_told');
select ok(not has_function_privilege('authenticated',
  'private.tell_page_admin(public.pages, uuid, uuid, bigint)', 'EXECUTE'),
  'authenticated cannot call tell_page_admin');

-- 1. Page admins ------------------------------------------------------------------------------
select pg_temp.act_as('17000000-0000-4000-8000-000000000002');
set local role authenticated;
insert into public.pages (handle, name, type, description) values
  ('limit_club', 'Limit Club', 'university_club', 'Club page for the limits tests.');
select public.add_page_member((select id from public.pages where handle = 'limit_club'), 'pat_seven');
reset role;
select results_eq('select * from pg_temp.told', 'values (0, 0)', 'a page in review tells nobody yet');

select pg_temp.act_as('17000000-0000-4000-8000-000000000001');
update public.pages set status = 'approved', approved_at = now() where handle = 'limit_club';
select results_eq('select * from pg_temp.told', 'values (1, 1)', 'approving the page tells its page admins');
select ok((select body like 'Olga Owner (@%' and body like '%/p/limit_club%' from private.email_outbox
           where kind = 'page.member_added' and recipient_id = '17000000-0000-4000-8000-000000000003'),
  'the email names who added them and links the page');
update public.pages set status = 'pending' where handle = 'limit_club';
update public.pages set status = 'approved' where handle = 'limit_club';
select results_eq('select * from pg_temp.told', 'values (1, 1)', 'approving again repeats nothing');

select pg_temp.act_as('17000000-0000-4000-8000-000000000002');
set local role authenticated;
select public.remove_page_member((select id from public.pages where handle = 'limit_club'), '17000000-0000-4000-8000-000000000003');
select public.add_page_member((select id from public.pages where handle = 'limit_club'), 'pat_seven');
reset role;
select results_eq('select * from pg_temp.told', 'values (1, 1)', 'adding the same person again soon repeats nothing');

update private.page_admin_told set told_at = now() - interval '31 days';
set local role authenticated;
select public.remove_page_member((select id from public.pages where handle = 'limit_club'), '17000000-0000-4000-8000-000000000003');
select public.add_page_member((select id from public.pages where handle = 'limit_club'), 'pat_seven');
reset role;
select results_eq('select * from pg_temp.told', 'values (2, 2)', 'after 30 days a new add tells them again');

set local role authenticated;
select public.add_page_member((select id from public.pages where handle = 'limit_club'), 'pat_seven')
from generate_series(1, 17);   -- 3 adds above, so this makes 20
select throws_ok($$ select public.add_page_member((select id from public.pages where handle = 'limit_club'), 'pat_seven') $$,
  'P0001', 'rate_limited', 'the 21st add in a day is refused');
reset role;
select pg_temp.act_as('17000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok($$ select public.add_page_member((select id from public.pages where handle = 'limit_club'), 'pat_seven') $$,
  'a Techhub admin has no daily limit');
reset role;

-- 2. Long reasons -----------------------------------------------------------------------------
select pg_temp.act_as('17000000-0000-4000-8000-000000000004');
set local role authenticated;
select public.request_organiser('Ron Club', 'Lead', null);
reset role;
select pg_temp.act_as('17000000-0000-4000-8000-000000000001');
set local role authenticated;
select lives_ok($$ select public.resolve_organiser_request(
    (select id from public.organiser_requests where user_id = '17000000-0000-4000-8000-000000000004'),
    'decline', repeat('ක', 1000)) $$, 'a 1,000-letter Sinhala reason works');
reset role;
select ok((select octet_length(params ->> 'reason') between 1300 and 1403 and params ->> 'reason' like '%…'
           from public.notifications where kind = 'organiser_request.declined'
             and user_id = '17000000-0000-4000-8000-000000000004'),
  'the notification has a shortened copy');
select is((select char_length(decline_reason) from public.organiser_requests
           where user_id = '17000000-0000-4000-8000-000000000004'), 1000, 'the request keeps the full reason');
select private.notify('17000000-0000-4000-8000-000000000004', 'page.rejected',
  jsonb_build_object('name', repeat('ක', 120), 'reason', repeat('😀', 5000)));
select is((select count(*)::int from public.notifications where kind = 'page.rejected'
           and user_id = '17000000-0000-4000-8000-000000000004'), 1, 'a long name and emoji reason fit too');

-- 3. Repeated date changes --------------------------------------------------------------------
select pg_temp.act_as(null);
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status, submitted_by) values
  ('37000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Moving Meetup', 'An event whose date moves.',
   now() + interval '10 days', now() + interval '11 days', 'online', 'none', 'approved', '17000000-0000-4000-8000-000000000002');
insert into public.reactions (user_id, event_id, kind) values
  ('17000000-0000-4000-8000-000000000003', '37000000-0000-4000-8000-000000000001', 'going');
update public.events set starts_at = now() + interval '10 days 1 hour' where id = '37000000-0000-4000-8000-000000000001';
update public.events set starts_at = now() + interval '10 days 2 hours' where id = '37000000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.notifications where kind = 'event.rescheduled'
           and event_id = '37000000-0000-4000-8000-000000000001'), 1, 'two date changes leave one unread notification');
select ok((select (params ->> 'old_starts_at')::timestamptz = now() + interval '10 days'
              and (params ->> 'new_starts_at')::timestamptz = now() + interval '10 days 2 hours'
           from public.notifications where kind = 'event.rescheduled' and event_id = '37000000-0000-4000-8000-000000000001'),
  'it has the first old date and the newest one');
update public.notifications set read_at = now() where event_id = '37000000-0000-4000-8000-000000000001';
update public.events set starts_at = now() + interval '10 days 3 hours' where id = '37000000-0000-4000-8000-000000000001';
select is((select count(*)::int from public.notifications where kind = 'event.rescheduled'
           and event_id = '37000000-0000-4000-8000-000000000001'), 2, 'a change after reading starts a new one');

-- 4. Alerts -----------------------------------------------------------------------------------
delete from vault.secrets where name = 'alert_ntfy_url';
select vault.create_secret('https://ntfy.example.com/techhub-test_topic', 'alert_ntfy_url');
delete from private.ops_alerts_sent;
select private.send_ops_alert('role_change', 't', 'm') from generate_series(1, 10);
insert into public.user_roles (user_id, role) values ('17000000-0000-4000-8000-000000000003', 'organiser');
select is((select count(*)::int from private.ops_alerts_sent), 10, 'other role changes stay within their limit');
insert into public.user_roles (user_id, role) values ('17000000-0000-4000-8000-000000000003', 'admin');
select is((select count(*)::int from private.ops_alerts_sent where kind = 'admin_role_change'), 1,
  'a new admin alerts even when the other limit is used up');
delete from public.user_roles where user_id = '17000000-0000-4000-8000-000000000003' and role = 'admin';
select is((select count(*)::int from private.ops_alerts_sent where kind = 'admin_role_change'), 2,
  'so does removing an admin');

select * from finish();
rollback;
