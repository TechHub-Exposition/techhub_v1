-- Heartbeat pings and the in-database orphaned-cover cleanup
-- (20261221000000_ops_heartbeats_and_cover_cleanup.sql, docs/runbooks/alerts-and-keys.md).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Schedules
select is((select command from cron.job where jobname = 'send-status-emails'),
  'select private.run_send_status_emails()', 'the email job pings its heartbeat after sending');
select is((select schedule from cron.job where jobname = 'cleanup-orphaned-covers'), '17 3 * * 0',
  'cover cleanup requests deletes weekly');
select is((select schedule from cron.job where jobname = 'settle-orphaned-covers'), '47 3 * * 0',
  'cover cleanup settles 30 minutes later, inside pg_net''s 6-hour answer window');

-- No API role can call any of it, and the old GitHub job's login is gone.
select ok(not has_function_privilege(r, f, 'execute'), r || ' cannot execute ' || f)
from unnest(array['anon', 'authenticated', 'service_role']) r,
     unnest(array['private.ping_heartbeat(text, integer, boolean)',
                  'private.run_send_status_emails()',
                  'private.request_orphaned_cover_deletes()',
                  'private.settle_orphaned_cover_deletes()']) f;
select ok(not exists (select 1 from pg_roles where rolname = 'storage_cleanup'),
  'the storage_cleanup login role is dropped');
select ok((select relrowsecurity from pg_class where oid = 'private.cover_cleanup_requests'::regclass),
  'cover_cleanup_requests has RLS');
select ok(not has_table_privilege(r, 'private.cover_cleanup_requests', 'select'),
  r || ' cannot read cover_cleanup_requests')
from unnest(array['anon', 'authenticated', 'service_role']) r;

-- Not configured (no Vault secrets): nothing is sent.
delete from vault.secrets where name in ('project_url', 'storage_cleanup_key',
  'healthcheck_email_cron_url', 'healthcheck_cover_cleanup_url');
select is(private.request_orphaned_cover_deletes(), 0, 'cleanup sends nothing without Vault secrets');
select lives_ok($$ select private.ping_heartbeat('healthcheck_email_cron_url') $$,
  'heartbeat is a no-op without its Vault secret');
select lives_ok($$ select private.run_send_status_emails() $$, 'the email job runs unconfigured');

-- A ping URL that isn't a plain https URL is refused (no request queued).
select vault.create_secret('http://example.com/x?y=1', 'healthcheck_email_cron_url');
create temp table q0 as select count(*) n from net.http_request_queue;
select private.ping_heartbeat('healthcheck_email_cron_url');
select is((select count(*) from net.http_request_queue), (select n from q0),
  'a non-https ping URL is not called');
delete from vault.secrets where name = 'healthcheck_email_cron_url';

-- Configured heartbeat: one GET, `/fail` on failure.
select vault.create_secret('https://hc-ping.com/0b6c2a4e-test', 'healthcheck_cover_cleanup_url');
select private.ping_heartbeat('healthcheck_cover_cleanup_url', 1, true);
select ok(exists (select 1 from net.http_request_queue
                  where method = 'GET' and url = 'https://hc-ping.com/0b6c2a4e-test/fail'),
  'a failed run pings <url>/fail');

-- project_url must be a Supabase project URL, so the key is never sent elsewhere.
select vault.create_secret('https://evil.example.com', 'project_url');
select vault.create_secret('sb_secret_test', 'storage_cleanup_key');
select is(private.request_orphaned_cover_deletes(), 0, 'the key is only sent to https://<ref>.supabase.co');
select ok(not exists (select 1 from net.http_request_queue where url like 'https://evil.example.com%'),
  'nothing goes to another host');
delete from vault.secrets where name = 'project_url';
select vault.create_secret('https://abcdefghij.supabase.co', 'project_url');

-- Safety cap: too many orphans in a bucket means a path-matching bug. Delete nothing.
insert into storage.buckets (id, name) values ('event-covers', 'event-covers') on conflict (id) do nothing;
insert into storage.objects (bucket_id, name, created_at)
select 'event-covers', 'cccccccc-0000-4000-8000-000000000001/' || g || '.webp', now() - interval '3 days'
from generate_series(1, 201) g;
delete from net.http_request_queue where url like 'https://hc-ping.com/%';
select is(private.request_orphaned_cover_deletes(), 0, 'over 200 orphans in a bucket: nothing is deleted');
select is((select count(*) from private.cover_cleanup_requests)::int, 0, 'and nothing was requested');
select ok(exists (select 1 from net.http_request_queue where url = 'https://hc-ping.com/0b6c2a4e-test/fail'),
  'the refusal pings /fail so the lead hears about it');
-- Storage forbids deleting objects with SQL; making them recent takes them off the orphan list.
update storage.objects set created_at = now()
where name like 'cccccccc-0000-4000-8000-000000000001/%';

-- Happy path: one DELETE per orphan, with the secret key in `apikey` only.
insert into storage.objects (bucket_id, name, created_at) values
  ('event-covers', 'cccccccc-0000-4000-8000-000000000002/dddddddd-0000-4000-8000-000000000002.webp',
   now() - interval '3 days');
select ok(private.request_orphaned_cover_deletes() >= 1, 'orphans are requested for deletion');
select ok(exists (
  select 1 from net.http_request_queue
  where method = 'DELETE'
    and url = 'https://abcdefghij.supabase.co/storage/v1/object/event-covers/cccccccc-0000-4000-8000-000000000002/dddddddd-0000-4000-8000-000000000002.webp'
    and headers ->> 'apikey' = 'sb_secret_test' and not headers ? 'Authorization'),
  'the delete goes to the Storage API with the secret key in apikey');
select is(private.request_orphaned_cover_deletes(), 0, 'a second run before settling sends nothing twice');

-- Settle: a 200 is audited, a 4xx is counted as failed and pings /fail. Answers are faked.
insert into net._http_response (id, status_code, content, created)
select request_id, case when name like 'cccccccc-0000-4000-8000-000000000002/%' then 200 else 400 end, '{}', now()
from private.cover_cleanup_requests;
delete from net.http_request_queue where url like 'https://hc-ping.com/%';
select private.settle_orphaned_cover_deletes();
select ok(exists (select 1 from net.http_request_queue where url like 'https://hc-ping.com/0b6c2a4e-test%'),
  'settle pings healthchecks.io once the run is settled');
select ok(exists (select 1 from public.audit_log where action = 'storage.orphaned_cover_deleted'
                  and target_id = 'cccccccc-0000-4000-8000-000000000002/dddddddd-0000-4000-8000-000000000002.webp'),
  'a deleted cover is audited');
select is((select count(*) from private.cover_cleanup_requests)::int, 0, 'settled requests are cleared');

select * from finish();
rollback;
