-- Ops: heartbeat pings for scheduled jobs, and the weekly orphaned-cover cleanup moved into the
-- database so the Storage secret key no longer has to live in GitHub.
-- Runbook: docs/runbooks/alerts-and-keys.md.
--
-- Everything here is inert until the lead adds Vault secrets on prod. Without them (local, dev,
-- CI) the heartbeat does nothing and the cleanup returns 0, the same "not configured" pattern as
-- `resend_api_key` in 20261214010000_status_emails.sql.
--
--   healthcheck_email_cron_url    healthchecks.io ping URL for the send-status-emails job
--   healthcheck_cover_cleanup_url healthchecks.io ping URL for the weekly cover cleanup
--   project_url                   https://<prod-ref>.supabase.co
--   storage_cleanup_key           a Supabase secret key (sb_secret_...) made only for this job

-- ------------------------------------------------------------------------------------------------
-- Heartbeat: GET a healthchecks.io ping URL from Vault. healthchecks.io alerts (ntfy, email) when
-- pings stop, so a job that silently stops running, or keeps failing, is noticed.
-- p_every_minutes thins out pings from a job that runs every minute. p_fail pings `<url>/fail`,
-- which alerts at once instead of waiting for the grace period.
-- ------------------------------------------------------------------------------------------------
create function private.ping_heartbeat(p_secret text, p_every_minutes integer default 1,
                                       p_fail boolean default false)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_url text;
begin
  if not p_fail and p_every_minutes > 1
     and extract(minute from now())::integer % p_every_minutes <> 0 then
    return;
  end if;
  select btrim(decrypted_secret) into v_url from vault.decrypted_secrets where name = p_secret;
  if v_url is null or v_url = '' then
    return;   -- not configured (local, dev)
  end if;
  if v_url !~ '^https://[A-Za-z0-9.-]+/[A-Za-z0-9/_-]+$' then
    raise warning 'ping_heartbeat: Vault secret % is not an https ping URL; not pinging', p_secret;
    return;
  end if;
  perform net.http_get(
    url := v_url || case when p_fail then '/fail' else '' end,
    timeout_milliseconds := 10000);
end;
$$;

-- send-status-emails runs every minute. The ping comes after the send, in the same statement, so
-- it only goes out when the run succeeded: an exception (or a stopped pg_cron) means no ping, and
-- healthchecks.io alerts once its grace period passes. One ping every 5 minutes is plenty.
create function private.run_send_status_emails()
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.send_queued_emails();
  perform private.ping_heartbeat('healthcheck_email_cron_url', 5);
end;
$$;

select cron.schedule('send-status-emails', '* * * * *', 'select private.run_send_status_emails()');

-- ------------------------------------------------------------------------------------------------
-- Orphaned-cover cleanup (NFR-COST-3), formerly scripts/cleanup-orphaned-covers.ts in a GitHub
-- workflow that needed SUPABASE_SERVICE_ROLE_KEY in a GitHub environment. Rows in storage.objects
-- can't be deleted with SQL (Storage blocks it, and it wouldn't free the file), so this still goes
-- through the Storage API, via pg_net, with a dedicated secret key kept in Vault. Only database
-- owners can read Vault, and they can already do anything, so the key reaches no one new.
--
-- Two steps, because pg_net sends requests only after the transaction commits:
--   request (Sunday 03:17 UTC): list orphans, apply the safety cap, send one DELETE per object.
--   settle  (Sunday 03:47 UTC): read the answers, audit each deleted object. pg_net keeps answers
--                               for 6 hours.
-- healthchecks.io gets exactly one ping per week: from request when there was nothing to delete or
-- it refused to run (`/fail`), otherwise from settle (`/fail` if any delete failed). Refusals warn
-- and return instead of raising, because a rollback would also cancel the `/fail` ping.
-- ------------------------------------------------------------------------------------------------
create table private.cover_cleanup_requests (
  request_id bigint primary key,
  bucket_id text not null,
  name text not null,
  requested_at timestamptz not null default now()
);
alter table private.cover_cleanup_requests enable row level security;
revoke all on private.cover_cleanup_requests from public, anon, authenticated, service_role;

create function private.request_orphaned_cover_deletes()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  -- Same safety cap the script had: an implausible share of a bucket "orphaned" means the path
  -- matching in list_orphaned_covers() has drifted from the upload convention. Delete nothing.
  c_max_share constant numeric := 0.2;
  c_min_bucket_for_share constant integer := 50;
  c_max_count constant integer := 200;
  v_url text;
  v_key text;
  v_headers jsonb;
  v_sent integer := 0;
  v_problem text;
  r record;
begin
  select btrim(decrypted_secret) into v_url from vault.decrypted_secrets where name = 'project_url';
  select btrim(decrypted_secret) into v_key from vault.decrypted_secrets where name = 'storage_cleanup_key';
  if coalesce(v_url, '') = '' or coalesce(v_key, '') = '' then
    return 0;   -- not configured (local, dev)
  end if;
  if v_url !~ '^https://[a-z0-9]+\.supabase\.co$' then
    v_problem := 'Vault project_url must be https://<ref>.supabase.co';
  elsif exists (select 1 from private.cover_cleanup_requests) then
    -- A run whose answers were never settled: settle it first so nothing is sent twice.
    v_problem := 'earlier requests are not settled yet; run private.settle_orphaned_cover_deletes()';
  else
    for r in
      select o.bucket_id, count(*) as n, max(o.bucket_total) as total
      from private.list_orphaned_covers() o group by o.bucket_id
    loop
      if r.n > c_max_count
         or (r.total >= c_min_bucket_for_share and r.n::numeric / r.total > c_max_share) then
        v_problem := format('refusing, %s of %s objects in "%s" look orphaned; check list_orphaned_covers() against the upload convention',
          r.n, r.total, r.bucket_id);
        exit;
      end if;
    end loop;
  end if;
  if v_problem is not null then
    raise warning 'request_orphaned_cover_deletes: %', v_problem;
    perform private.ping_heartbeat('healthcheck_cover_cleanup_url', 1, true);
    return 0;
  end if;

  -- sb_secret_ keys go in `apikey` only; a legacy service_role JWT also needs Authorization.
  v_headers := jsonb_build_object('apikey', v_key);
  if v_key like 'eyJ%' then
    v_headers := v_headers || jsonb_build_object('Authorization', 'Bearer ' || v_key);
  end if;

  for r in select o.bucket_id, o.name from private.list_orphaned_covers() o loop
    -- Upload paths are `<uuid>/<uuid>.<ext>`; anything else would need URL-encoding and is not
    -- something the app writes, so leave it for a human.
    if r.name !~ '^[A-Za-z0-9_-]+(/[A-Za-z0-9_.-]+)*$' or r.name ~ '\.\.' then
      raise warning 'request_orphaned_cover_deletes: skipping unexpected object name in %', r.bucket_id;
      continue;
    end if;
    insert into private.cover_cleanup_requests (request_id, bucket_id, name)
    values (net.http_delete(
              url := v_url || '/storage/v1/object/' || r.bucket_id || '/' || r.name,
              headers := v_headers,
              timeout_milliseconds := 10000),
            r.bucket_id, r.name);
    v_sent := v_sent + 1;
  end loop;
  if v_sent = 0 then
    perform private.ping_heartbeat('healthcheck_cover_cleanup_url');   -- nothing to do: healthy
  end if;
  return v_sent;
end;
$$;

create function private.settle_orphaned_cover_deletes()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_failed integer := 0;
  v_deleted integer := 0;
  v_pending integer := 0;
  v_settled integer := 0;
  r record;
begin
  for r in
    select q.request_id, q.bucket_id, q.name, q.requested_at, resp.status_code
    from private.cover_cleanup_requests q
    left join net._http_response resp on resp.id = q.request_id
  loop
    if r.status_code between 200 and 299 then
      perform private.log_orphaned_cover_deleted(r.bucket_id, r.name);
      v_deleted := v_deleted + 1;
    elsif r.status_code is null and r.requested_at > now() - interval '1 hour' then
      v_pending := v_pending + 1;
      continue;   -- not answered yet; run settle again later
    else
      -- Failed, or no answer within the hour. The object is still orphaned, so next week's run
      -- lists it again.
      v_failed := v_failed + 1;
    end if;
    v_settled := v_settled + 1;
    delete from private.cover_cleanup_requests where request_id = r.request_id;
  end loop;

  -- Ping once the whole run is settled. A settle with nothing to do stays quiet, so it never
  -- overrides a `/fail` from request.
  if v_settled > 0 and v_pending = 0 then
    perform private.ping_heartbeat('healthcheck_cover_cleanup_url', 1, v_failed > 0);
  end if;
  if v_failed > 0 then
    raise warning 'settle_orphaned_cover_deletes: % delete(s) failed; see net._http_response', v_failed;
  end if;
  return v_deleted;
end;
$$;

select cron.schedule('cleanup-orphaned-covers', '17 3 * * 0', 'select private.request_orphaned_cover_deletes()');
select cron.schedule('settle-orphaned-covers', '47 3 * * 0', 'select private.settle_orphaned_cover_deletes()');

-- The GitHub job and its database login are gone. Nothing else used the role (its
-- storage-cleanup environment was still a pending launch step).
revoke execute on function private.list_orphaned_covers(interval) from storage_cleanup;
revoke execute on function private.log_orphaned_cover_deleted(text, text) from storage_cleanup;
revoke usage on schema private from storage_cleanup;
drop role storage_cleanup;

revoke execute on function
  private.ping_heartbeat(text, integer, boolean),
  private.run_send_status_emails(),
  private.request_orphaned_cover_deletes(),
  private.settle_orphaned_cover_deletes()
  from public, anon, authenticated, service_role;
