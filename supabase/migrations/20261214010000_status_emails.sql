-- Status emails (FR-MAIL-1..6, SRS §3.21): tell a user when an admin decides on their page, event,
-- organiser request or verification.
--
-- Why Postgres sends and not the Worker: the app runs on the user's JWT and can't read anyone
-- else's email (NFR-PRIV-1), and request-handling code holds no secret keys (SEC-5). So an AFTER
-- INSERT trigger on audit_log turns admin decisions into rows in private.email_outbox, and a
-- pg_cron job posts them to Resend through pg_net with an API key from Supabase Vault.
--
-- Nothing is sent until the Vault secret `resend_api_key` exists (prod only, see
-- docs/runbooks/production-launch.md). Without it the outbox fills and is pruned after 30 days.

create extension if not exists pg_net;                      -- creates and owns schema `net`
create extension if not exists pg_cron with schema pg_catalog;

-- ------------------------------------------------------------------------------------------------
-- Outbox (DR-31). Private schema, RLS on, no grants: only the trigger and the cron job touch it.
-- Recipients are resolved at send time, so the outbox stores no email addresses.
-- ------------------------------------------------------------------------------------------------
create table private.email_outbox (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  audit_id bigint not null,
  kind text not null,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  subject text not null check (char_length(subject) <= 200),
  body text not null check (char_length(body) <= 5000),
  tx_id xid8 not null default pg_catalog.pg_current_xact_id(),
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  attempts smallint not null default 0,
  request_id bigint,
  last_attempt_at timestamptz,
  sent_at timestamptz,
  last_error text check (char_length(last_error) <= 500)
);
alter table private.email_outbox enable row level security;
revoke all on private.email_outbox from public, anon, authenticated, service_role;
create index email_outbox_queued_idx on private.email_outbox (id) where status in ('queued', 'sending');
create index email_outbox_tx_idx on private.email_outbox (tx_id, recipient_id, kind);
create index email_outbox_sent_idx on private.email_outbox (sent_at) where sent_at is not null;

-- ------------------------------------------------------------------------------------------------
-- Enqueue: one email per admin decision. Only actions taken by an admin on someone else's item
-- send mail; system changes (no JWT, SQL in CI) and an admin's own items don't.
-- ------------------------------------------------------------------------------------------------
create function private.audit_log_enqueue_email()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c_site constant text := 'https://techhub.exposition.lk';
  c_footer constant text := E'\n\n-- \nTechhub (techhub.exposition.lk). You get this email because you have a Techhub account '
    'and an admin made a decision about something of yours. Questions: reply to this email.';
  v_reason text := nullif(btrim(new.reason), '');
  v_to uuid;
  v_recipients uuid[];
  v_name text;
  v_link text;
  v_subject text;
  v_body text;
  v_plural_subject text;
  v_plural_body text;
begin
  if new.action not in (
       'page.approved', 'page.rejected', 'page.unpublished', 'page.verified', 'page.unverified',
       'event.approved', 'event.rejected', 'event.unpublished',
       'organiser_request.approved', 'organiser_request.declined',
       'profile.verified', 'profile.unverified')
     or new.actor_id is null
     or not exists (select 1 from public.user_roles where user_id = new.actor_id and role = 'admin') then
    return null;
  end if;

  if new.target_table = 'pages' then
    -- Every owner of the page (FR-PAGE-7); page admins don't get decision emails.
    select p.name, c_site || '/p/' || p.handle,
           array(select m.user_id from public.page_members m where m.page_id = p.id and m.role = 'owner')
    into v_name, v_link, v_recipients
    from public.pages p where p.id = new.target_id::uuid;
  elsif new.target_table = 'events' then
    select array[e.submitted_by], e.title, c_site || '/e/' || e.slug into v_recipients, v_name, v_link
    from public.events e where e.id = new.target_id::uuid;
  elsif new.target_table = 'organiser_requests' then
    select array[r.user_id], r.org_name, coalesce(v_reason, r.decline_reason) into v_recipients, v_name, v_reason
    from public.organiser_requests r where r.id = new.target_id::uuid;
  elsif new.target_table = 'profiles' then
    select array[p.id], coalesce(p.display_name, p.handle), c_site || '/u/' || p.handle into v_recipients, v_name, v_link
    from public.profiles p where p.id = new.target_id::uuid;
  end if;

  if v_name is null or coalesce(cardinality(v_recipients), 0) = 0 then
    return null;
  end if;

  case new.action
    when 'page.approved' then
      v_subject := 'Your page ' || v_name || ' is live on Techhub';
      v_body := 'An admin approved your page "' || v_name || '". It is now public:' || E'\n' || v_link
        || E'\n\nYou can now submit events from the page.';
    when 'page.rejected' then
      v_subject := 'Your page ' || v_name || ' was not approved';
      v_body := 'An admin did not approve your page "' || v_name || '".'
        || coalesce(E'\n\nReason: ' || v_reason, '')
        || E'\n\nYou can edit the page and it goes back to review:' || E'\n' || c_site || '/me/pages';
    when 'page.unpublished' then
      v_subject := 'Your page ' || v_name || ' was unpublished';
      v_body := 'An admin took your page "' || v_name || '" off Techhub for review.'
        || coalesce(E'\n\nReason: ' || v_reason, '')
        || E'\n\nYour pages:' || E'\n' || c_site || '/me/pages';
    when 'page.verified' then
      v_subject := 'Your page ' || v_name || ' is verified on Techhub';
      v_body := 'An admin verified your page "' || v_name || '":' || E'\n' || v_link
        || E'\n\nPlease turn on 2-step verification on the Google or LinkedIn account you use for '
        || 'Techhub. A verified page publishes events without review, so its owner account needs '
        || 'the extra protection.';
    when 'page.unverified' then
      v_subject := 'Verification removed for your page ' || v_name;
      v_body := 'An admin removed the verified badge from your page "' || v_name || '". New events '
        || 'from the page go through review again.' || E'\n' || v_link;
    when 'event.approved' then
      v_subject := 'Your event ' || v_name || ' is live on Techhub';
      v_body := 'An admin approved your event "' || v_name || '". It is now public:' || E'\n' || v_link;
    when 'event.rejected' then
      v_subject := 'Your event ' || v_name || ' was not approved';
      v_body := 'An admin did not approve your event "' || v_name || '".'
        || coalesce(E'\n\nReason: ' || v_reason, '')
        || E'\n\nYou can edit it and resubmit:' || E'\n' || c_site || '/me/submissions';
    when 'event.unpublished' then
      v_subject := 'Your event ' || v_name || ' was unpublished';
      v_body := 'An admin took your event "' || v_name || '" off Techhub for review.'
        || coalesce(E'\n\nReason: ' || v_reason, '')
        || E'\n\nYour submissions:' || E'\n' || c_site || '/me/submissions';
      v_plural_subject := 'Some of your events were unpublished';
      v_plural_body := 'An admin took several of your events off Techhub for review.'
        || coalesce(E'\n\nReason: ' || v_reason, '')
        || E'\n\nYour submissions:' || E'\n' || c_site || '/me/submissions';
    when 'organiser_request.approved' then
      v_subject := 'You are now an organiser on Techhub';
      v_body := 'An admin approved your organiser request for "' || v_name || '". You can now '
        || 'create a page for it; pages are reviewed before they go public.'
        || E'\n' || c_site || '/me/pages';
    when 'organiser_request.declined' then
      v_subject := 'Your organiser request was declined';
      v_body := 'An admin declined your organiser request for "' || v_name || '".'
        || coalesce(E'\n\nReason: ' || v_reason, '')
        || E'\n\nDetails:' || E'\n' || c_site || '/me/organiser';
    when 'profile.verified' then
      v_subject := 'Your account is verified on Techhub';
      v_body := 'An admin verified your Techhub account:' || E'\n' || v_link
        || E'\n\nPlease turn on 2-step verification on the Google or LinkedIn account you use for '
        || 'Techhub. A verified account publishes events without review, so it needs the extra '
        || 'protection.';
    when 'profile.unverified' then
      v_subject := 'Verification removed from your Techhub account';
      v_body := 'An admin removed the verified badge from your account. New events you submit go '
        || 'through review again.' || E'\n' || v_link;
  end case;

  v_subject := left(regexp_replace(v_subject, '[[:cntrl:]]+', ' ', 'g'), 200);
  v_body := left(v_body, 4500) || c_footer;

  foreach v_to in array v_recipients loop
    -- No mail for an admin's own items or for deleted accounts.
    continue when v_to is null or v_to = new.actor_id
      or not exists (select 1 from public.profiles where id = v_to and deleted_at is null);

    -- unpublish_all writes one audit row per event: one email per person, not one per event.
    if exists (select 1 from private.email_outbox
               where tx_id = pg_catalog.pg_current_xact_id() and recipient_id = v_to and kind = new.action) then
      if v_plural_subject is not null then
        update private.email_outbox
        set subject = v_plural_subject, body = left(v_plural_body, 4500) || c_footer
        where tx_id = pg_catalog.pg_current_xact_id() and recipient_id = v_to and kind = new.action;
      end if;
      continue;
    end if;

    insert into private.email_outbox (audit_id, kind, recipient_id, subject, body)
    values (new.id, new.action, v_to, v_subject, v_body);
  end loop;
  return null;
end;
$$;

create trigger audit_log_enqueue_email after insert on public.audit_log
  for each row execute function private.audit_log_enqueue_email();

-- ------------------------------------------------------------------------------------------------
-- Send: run by pg_cron every minute. Settles finished requests, then posts up to p_batch queued
-- emails, never more than the daily cap (Resend Free allows 100 a day). Returns the number posted.
-- Retries 429/5xx/timeouts up to 3 attempts; other 4xx fail at once.
-- ------------------------------------------------------------------------------------------------
create function private.send_queued_emails(p_batch integer default 20, p_daily_cap integer default 95)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_key text;
  v_from text;
  v_room integer;
  v_email text;
  v_request bigint;
  v_posted integer := 0;
  r record;
begin
  -- 1. Settle requests pg_net has answered.
  update private.email_outbox o
  set status = case
        when resp.status_code between 200 and 299 then 'sent'
        when o.attempts < 3 and (resp.status_code is null or resp.status_code = 429 or resp.status_code >= 500)
          then 'queued'
        else 'failed' end,
      sent_at = case when resp.status_code between 200 and 299 then now() end,
      last_error = case when resp.status_code between 200 and 299 then null
        else left(coalesce(resp.status_code::text, 'no status') || ': '
                  || coalesce(resp.error_msg, resp.content, ''), 500) end,
      request_id = null
  from net._http_response resp
  where o.status = 'sending' and resp.id = o.request_id;

  -- pg_net keeps responses for 6 hours; a request with no answer after an hour is retried.
  -- The Idempotency-Key below stops Resend sending it twice.
  update private.email_outbox
  set status = case when attempts < 3 then 'queued' else 'failed' end,
      last_error = 'no response', request_id = null
  where status = 'sending' and last_attempt_at < now() - interval '1 hour';

  -- Keep 30 days of history, then forget the content.
  delete from private.email_outbox
  where created_at < now() - interval '30 days' and status in ('sent', 'failed', 'skipped', 'queued');

  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'resend_api_key';
  if v_key is null or btrim(v_key) = '' then
    return 0;   -- not configured (local, dev): queue only
  end if;
  select decrypted_secret into v_from from vault.decrypted_secrets where name = 'email_from';
  v_from := coalesce(nullif(btrim(v_from), ''), 'Techhub <notifications@techhub.exposition.lk>');

  select greatest(0, p_daily_cap - count(*))::integer into v_room
  from private.email_outbox
  where sent_at > now() - interval '24 hours' or status = 'sending';

  for r in
    select o.id, o.recipient_id, o.subject, o.body
    from private.email_outbox o
    where o.status = 'queued'
    order by o.id
    limit least(p_batch, v_room)
    for update skip locked
  loop
    select u.email into v_email
    from auth.users u
    join public.profiles p on p.id = u.id and p.deleted_at is null
    where u.id = r.recipient_id;

    if v_email is null then
      update private.email_outbox set status = 'skipped', last_error = 'no address' where id = r.id;
      continue;
    end if;

    v_request := net.http_post(
      url := 'https://api.resend.com/emails',
      body := jsonb_build_object(
        'from', v_from,
        'to', jsonb_build_array(v_email),
        'reply_to', 'privacy@exposition.lk',
        'subject', r.subject,
        'text', r.body),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || v_key,
        'Content-Type', 'application/json',
        'Idempotency-Key', 'techhub-email-' || r.id),
      timeout_milliseconds := 10000);

    update private.email_outbox
    set status = 'sending', request_id = v_request, attempts = attempts + 1, last_attempt_at = now()
    where id = r.id;
    v_posted := v_posted + 1;
  end loop;

  return v_posted;
end;
$$;

select cron.schedule('send-status-emails', '* * * * *', 'select private.send_queued_emails()');

revoke execute on all functions in schema private, public from public;
