-- Phone alert (ntfy) whenever a role in public.user_roles is granted or removed: admin, organiser
-- or author. Gaining admin is the most valuable thing an attacker can do here, and it should never
-- happen without the lead knowing within a minute. Runbook: docs/runbooks/alerts-and-keys.md §5.
--
-- Inert until the lead adds the Vault secret on prod, the same "not configured" pattern as
-- ping_heartbeat() in 20261221000000_ops_heartbeats_and_cover_cleanup.sql:
--
--   alert_ntfy_url   https://ntfy.sh/<secret topic>, the same value as the ALERT_NTFY_URL secrets
--
-- Never add it on techhub-dev: dev role changes would page the lead.
--
-- Privacy: the alert says which role changed, how many rows, the new totals and whether a signed-in
-- admin did it through the app or someone ran SQL. Never a user id, name or email: anyone who
-- learns the topic name can read it. Who it was is in public.audit_log (user_roles_audit trigger).
--
-- pg_net sends requests only after the transaction commits, so a rolled-back grant sends nothing.

-- ------------------------------------------------------------------------------------------------
-- Throttle log: at most p_max_per_hour alerts of one kind per rolling hour, so a bulk change or a
-- loop can't flood the phone (or get the topic rate-limited by ntfy.sh). Rows older than a day are
-- pruned on each send.
-- ------------------------------------------------------------------------------------------------
create table private.ops_alerts_sent (
  id bigint generated always as identity primary key,
  kind text not null,
  sent_at timestamptz not null default now()
);
create index ops_alerts_sent_kind_idx on private.ops_alerts_sent (kind, sent_at desc);
alter table private.ops_alerts_sent enable row level security;
revoke all on private.ops_alerts_sent from public, anon, authenticated, service_role;

-- Publishes through ntfy's JSON API (POST to the server root with the topic in the body), because
-- net.http_post takes a jsonb body. Returns true when a request was queued.
create function private.send_ops_alert(p_kind text, p_title text, p_message text,
                                       p_priority integer default 4,
                                       p_max_per_hour integer default 10)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_url text;
  v_parts text[];
  v_sent integer;
  v_message text := p_message;
begin
  select btrim(decrypted_secret) into v_url from vault.decrypted_secrets where name = 'alert_ntfy_url';
  if v_url is null or v_url = '' then
    return false;   -- not configured (local, dev)
  end if;
  v_parts := regexp_match(v_url, '^(https://[A-Za-z0-9.-]+)/([A-Za-z0-9_-]{1,64})$');
  if v_parts is null then
    raise warning 'send_ops_alert: Vault secret alert_ntfy_url is not https://<server>/<topic>; not sending';
    return false;
  end if;

  select count(*) into v_sent from private.ops_alerts_sent
  where kind = p_kind and sent_at > now() - interval '1 hour';
  if v_sent >= p_max_per_hour then
    return false;
  end if;
  if v_sent = p_max_per_hour - 1 then
    v_message := v_message || E'\n\nAlert limit reached: further "' || p_kind
      || '" alerts are paused for up to an hour. Check public.audit_log.';
  end if;

  delete from private.ops_alerts_sent where sent_at < now() - interval '1 day';
  insert into private.ops_alerts_sent (kind) values (p_kind);
  perform net.http_post(
    url := v_parts[1] || '/',
    body := jsonb_build_object(
      'topic', v_parts[2],
      'title', p_title,
      'message', v_message,
      'priority', least(greatest(p_priority, 1), 5),
      'tags', jsonb_build_array('rotating_light')),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000);
  return true;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- The alert. One per statement (statement-level triggers with transition tables), so approving one
-- organiser sends one alert and a bulk SQL insert also sends one.
-- ------------------------------------------------------------------------------------------------
create function private.role_label(p_role text, p_n bigint)
returns text
language sql immutable set search_path = ''
as $$
  -- US English for the reader; the stored value stays `organiser` (AGENTS.md conventions).
  select p_n::text || ' ' || case p_role when 'organiser' then 'organizer' else p_role end
    || case when p_n = 1 then '' else 's' end;
$$;

create function private.alert_role_change(p_granted jsonb, p_removed jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  -- p_granted / p_removed: {"admin": 1, "organiser": 2}
  v_lines text[] := '{}'::text[];
  v_totals text;
  v_admin_granted boolean := coalesce((p_granted ->> 'admin')::integer, 0) > 0;
  v_by text;
begin
  if p_granted = '{}'::jsonb and p_removed = '{}'::jsonb then
    return;
  end if;
  if p_granted <> '{}'::jsonb then
    v_lines := v_lines || ('Granted: ' || (
      select string_agg(private.role_label(k, v::bigint), ', ' order by k)
      from jsonb_each_text(p_granted) as g (k, v)));
  end if;
  if p_removed <> '{}'::jsonb then
    v_lines := v_lines || ('Removed: ' || (
      select string_agg(private.role_label(k, v::bigint), ', ' order by k)
      from jsonb_each_text(p_removed) as r (k, v))
      || ' (deleting an account also removes its roles)');
  end if;

  select 'Now: ' || coalesce(string_agg(private.role_label(role, n), ', ' order by role), 'no roles')
  into v_totals
  from (select role, count(*) as n from public.user_roles group by role) t;
  v_lines := v_lines || v_totals;

  -- auth.uid() is set only for requests through the Data API with a user's JWT, i.e. the app's
  -- admin screens. Anything else is SQL (dashboard, a migration, a stolen DB password).
  if auth.uid() is not null then
    v_by := 'By: a signed-in admin in the app.';
  else
    v_by := 'By: SQL, not the app (database user ' || session_user || ').';
  end if;
  v_lines := v_lines || v_by
    || 'Not expected? SQL Editor: select * from public.audit_log where target_table = ''user_roles'' order by at desc limit 10;'::text;

  perform private.send_ops_alert(
    'role_change',
    case when v_admin_granted then 'Techhub: someone was made ADMIN' else 'Techhub: role change' end,
    array_to_string(v_lines, E'\n'),
    case when v_admin_granted then 5 else 4 end);
end;
$$;

create function private.user_roles_alert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_granted jsonb := '{}';
  v_removed jsonb := '{}';
begin
  if tg_op = 'TRUNCATE' then
    perform private.send_ops_alert('role_change', 'Techhub: ALL roles removed',
      'public.user_roles was truncated: nobody is an admin or organizer now. By: SQL (database user '
        || session_user || ').', 5);
    return null;
  end if;
  -- Each branch names only the transition tables its event has: plpgsql plans a statement when it
  -- first runs, and old_rows doesn't exist on INSERT (nor new_rows on DELETE).
  if tg_op = 'INSERT' then
    select coalesce(jsonb_object_agg(role, n), '{}') into v_granted
    from (select role, count(*) as n from new_rows group by role) t;
  elsif tg_op = 'DELETE' then
    select coalesce(jsonb_object_agg(role, n), '{}') into v_removed
    from (select role, count(*) as n from old_rows group by role) t;
  else
    select coalesce(jsonb_object_agg(role, n), '{}') into v_granted
    from (select n.role, count(*) as n from new_rows n
          where not exists (select 1 from old_rows o where o.user_id = n.user_id and o.role = n.role)
          group by n.role) t;
    select coalesce(jsonb_object_agg(role, n), '{}') into v_removed
    from (select o.role, count(*) as n from old_rows o
          where not exists (select 1 from new_rows n where n.user_id = o.user_id and n.role = o.role)
          group by o.role) t;
  end if;
  perform private.alert_role_change(v_granted, v_removed);
  return null;
end;
$$;

-- Transition tables allow only one event per trigger, hence three (plus TRUNCATE, which has none).
create trigger user_roles_alert_insert after insert on public.user_roles
  referencing new table as new_rows
  for each statement execute function private.user_roles_alert();
create trigger user_roles_alert_update after update on public.user_roles
  referencing old table as old_rows new table as new_rows
  for each statement execute function private.user_roles_alert();
create trigger user_roles_alert_delete after delete on public.user_roles
  referencing old table as old_rows
  for each statement execute function private.user_roles_alert();
create trigger user_roles_alert_truncate after truncate on public.user_roles
  for each statement execute function private.user_roles_alert();

revoke execute on function
  private.send_ops_alert(text, text, text, integer, integer),
  private.role_label(text, bigint),
  private.alert_role_change(jsonb, jsonb),
  private.user_roles_alert()
  from public, anon, authenticated, service_role;
