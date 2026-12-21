-- Phone alerts on role changes (20261221010000_role_change_alerts.sql, alerts-and-keys.md §5).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('21000000-0000-4000-8000-000000000001', 'admin@test.local'),
  ('21000000-0000-4000-8000-000000000002', 'org@test.local'),
  ('21000000-0000-4000-8000-000000000003', 'other@test.local');

create temp view ntfy as
  select body, convert_from(body, 'utf8')::jsonb as j, url from net.http_request_queue
  where url = 'https://ntfy.example.com/';

-- Nobody but the database owner can call any of it, or read the throttle log.
select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot execute ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) r,
     unnest(array['private.send_ops_alert(text, text, text, integer, integer)',
                  'private.alert_role_change(jsonb, jsonb)',
                  'private.user_roles_alert()']) f;
select ok((select relrowsecurity from pg_class where oid = 'private.ops_alerts_sent'::regclass),
  'ops_alerts_sent has RLS');
select ok(not has_table_privilege(r, 'private.ops_alerts_sent', 'select'), r || ' cannot read ops_alerts_sent')
from unnest(array['anon', 'authenticated', 'service_role']) r;

-- Not configured (dev, local): a grant works and sends nothing.
delete from vault.secrets where name = 'alert_ntfy_url';
create temp table q0 as select count(*) n from net.http_request_queue;
insert into public.user_roles (user_id, role) values ('21000000-0000-4000-8000-000000000001', 'admin');
select is((select count(*) from net.http_request_queue), (select n from q0), 'no Vault secret: no alert');

-- A secret that isn't https://<server>/<topic> is refused.
select vault.create_secret('http://ntfy.example.com/topic', 'alert_ntfy_url');
insert into public.user_roles (user_id, role) values ('21000000-0000-4000-8000-000000000003', 'author');
select is((select count(*) from net.http_request_queue), (select n from q0), 'a non-https ntfy URL is not called');
delete from vault.secrets where name = 'alert_ntfy_url';

-- Configured.
select vault.create_secret('https://ntfy.example.com/techhub-test_topic', 'alert_ntfy_url');

-- Admin granted by SQL: one urgent alert, JSON publish to the server root, no ids or emails.
insert into public.user_roles (user_id, role) values ('21000000-0000-4000-8000-000000000002', 'admin');
select is((select count(*) from ntfy)::int, 1, 'one alert per statement');
select is((select j ->> 'topic' from ntfy), 'techhub-test_topic', 'topic goes in the JSON body');
select is((select j ->> 'title' from ntfy), 'Techhub: someone was made ADMIN', 'admin grant has its own title');
select is((select (j ->> 'priority')::int from ntfy), 5, 'admin grant is max priority');
select matches((select j ->> 'message' from ntfy), 'Granted: 1 admin', 'says what was granted');
select matches((select j ->> 'message' from ntfy), 'Now: [0-9]+ admins, [0-9]+ authors?', 'gives the new totals');
select matches((select j ->> 'message' from ntfy), 'By: SQL, not the app', 'says it came from SQL, not the app');
select ok((select j ->> 'message' from ntfy) !~ '21000000|@test\.local', 'no user id or email in the alert');
delete from net.http_request_queue where url = 'https://ntfy.example.com/';

-- Bulk statement: one alert, US spelling for the organiser role.
insert into public.user_roles (user_id, role) values
  ('21000000-0000-4000-8000-000000000002', 'organiser'),
  ('21000000-0000-4000-8000-000000000003', 'organiser');
select is((select count(*) from ntfy)::int, 1, 'a two-row insert sends one alert');
select is((select j ->> 'title' from ntfy), 'Techhub: role change', 'non-admin grant has the plain title');
select is((select (j ->> 'priority')::int from ntfy), 4, 'non-admin grant is high, not max, priority');
select matches((select j ->> 'message' from ntfy), 'Granted: 2 organizers', 'organiser is spelled organizer');
delete from net.http_request_queue where url = 'https://ntfy.example.com/';

-- Revoked by a signed-in admin through the app's RPC.
select set_config('request.jwt.claims', '{"sub": "21000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.revoke_organiser('21000000-0000-4000-8000-000000000003', 'Test revoke');
reset role;
select set_config('request.jwt.claims', '', true);
select is((select count(*) from ntfy)::int, 1, 'revoking through the app alerts');
select matches((select j ->> 'message' from ntfy), 'Removed: 1 organizer', 'says what was removed');
select matches((select j ->> 'message' from ntfy), 'By: a signed-in admin in the app', 'says it came from the app');
delete from net.http_request_queue where url = 'https://ntfy.example.com/';

-- Update that swaps a role: reported as one removal and one grant.
update public.user_roles set role = 'author'
where user_id = '21000000-0000-4000-8000-000000000002' and role = 'organiser';
select matches((select j ->> 'message' from ntfy), 'Granted: 1 author', 'update reports the new role');
select matches((select j ->> 'message' from ntfy), 'Removed: 1 organizer', 'and the old one');
delete from net.http_request_queue where url = 'https://ntfy.example.com/';

-- A rolled-back change sends nothing (pg_net queues inside the transaction).
savepoint s;
insert into public.user_roles (user_id, role) values ('21000000-0000-4000-8000-000000000003', 'admin');
rollback to savepoint s;
select is((select count(*) from ntfy)::int, 0, 'a rolled-back grant sends nothing');

-- Throttle: at most 10 per hour per kind; the 10th says so.
delete from private.ops_alerts_sent;
select private.send_ops_alert('role_change', 't', 'm') from generate_series(1, 12);
select is((select count(*) from ntfy)::int, 10, 'at most 10 role alerts per hour');
select is((select count(*) from ntfy where j ->> 'message' like '%Alert limit reached%')::int, 1,
  'the last one before the pause says alerts are paused');
delete from net.http_request_queue where url = 'https://ntfy.example.com/';

-- Truncate is the loudest of all.
delete from private.ops_alerts_sent;
truncate public.user_roles;
select is((select j ->> 'title' from ntfy), 'Techhub: ALL roles removed', 'truncate alerts');

select * from finish();
rollback;
