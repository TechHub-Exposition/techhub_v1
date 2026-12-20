-- More emails (SRS §3.21, FR-MAIL-7..10), on the outbox and sender from 20261214010000_status_emails.sql:
--   FR-MAIL-7  a page edit proposal is approved or rejected (to the page's owners)
--   FR-MAIL-8  added as a page admin, or made a page owner (transfer, reassign, admin add)
--   FR-MAIL-9  an event you marked Interested or Going is canceled or its start time changes
--   FR-MAIL-10 a branded welcome email when a new account finishes onboarding
--
-- Daily cap (Resend Free, 100/day): the outbox gets a priority. 0 = status emails about the
-- recipient's own items, 1 = saved-event updates, 2 = welcome. The sender posts in priority order
-- and keeps the last 20 of the day's 95 for priority 0, so a busy signup day or a big event's
-- cancellation can't hold up decision emails. Saved-event emails are dropped once the event has
-- ended; welcome emails are dropped after 3 days.

-- ------------------------------------------------------------------------------------------------
-- Outbox columns
-- ------------------------------------------------------------------------------------------------
alter table private.email_outbox alter column audit_id drop not null;   -- welcome has no audit row
alter table private.email_outbox
  add column priority smallint not null default 0 check (priority between 0 and 2),
  add column ref uuid,                                                  -- the event, for FR-MAIL-9
  add column html text check (char_length(html) <= 20000),
  add column expires_at timestamptz;
drop index private.email_outbox_queued_idx;
create index email_outbox_queued_idx on private.email_outbox (priority, id) where status in ('queued', 'sending');
create index email_outbox_ref_idx on private.email_outbox (ref, recipient_id) where ref is not null and status = 'queued';

-- ------------------------------------------------------------------------------------------------
-- The start time people last saw for each published event (FR-MAIL-9). An approved event whose
-- date changes can go back to review; savers hear about the new date when it is public again,
-- compared with this, not with the pending edit. Private, RLS on, no grants.
-- ------------------------------------------------------------------------------------------------
create table private.event_public_start (
  event_id uuid primary key references public.events (id) on delete cascade,
  starts_at timestamptz not null
);
alter table private.event_public_start enable row level security;
revoke all on private.event_public_start from public, anon, authenticated, service_role;
insert into private.event_public_start (event_id, starts_at)
select id, starts_at from public.events where status = 'approved';

-- ------------------------------------------------------------------------------------------------
-- Helpers
-- ------------------------------------------------------------------------------------------------
create function private.email_when(p_at timestamptz)
returns text
language sql stable set search_path = ''
as $$
  -- C-4: Sri Lanka time. "Saturday, December 27, 2026 at 6:00 PM"
  select pg_catalog.to_char(p_at at time zone 'Asia/Colombo', 'FMDay, FMMonth FMDD, YYYY "at" FMHH12:MI AM');
$$;

create function private.html_escape(p_text text)
returns text
language sql immutable set search_path = ''
as $$
  select replace(replace(replace(replace(replace(coalesce(p_text, ''),
    '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;');
$$;

-- Queue one email unless it goes to the person who caused it, nobody, or a deleted account.
create function private.queue_email(
  p_audit_id bigint, p_kind text, p_to uuid, p_actor uuid, p_subject text, p_body text,
  p_priority smallint default 0, p_ref uuid default null, p_html text default null,
  p_expires_at timestamptz default null)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_to is null or p_to = p_actor
     or not exists (select 1 from public.profiles where id = p_to and deleted_at is null) then
    return false;
  end if;
  insert into private.email_outbox (audit_id, kind, recipient_id, subject, body, priority, ref, html, expires_at)
  values (p_audit_id, p_kind, p_to, left(regexp_replace(p_subject, '[[:cntrl:]]+', ' ', 'g'), 200),
          left(p_body, 5000), p_priority, p_ref, p_html, p_expires_at);
  return true;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- FR-MAIL-9: saved events. Runs for every audit row on an event, from any actor (an admin's SQL
-- fix of a date matters to savers too); the person who made the change gets no email.
-- ------------------------------------------------------------------------------------------------
create function private.queue_saved_event_emails(p_audit public.audit_log)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c_site constant text := 'https://techhub.exposition.lk';
  e public.events;
  v_prev timestamptz;
  v_kind text;
  v_subject text;
  v_body text;
  v_footer text;
  r record;
begin
  select * into e from public.events where id = p_audit.target_id::uuid;
  if not found then
    return;
  end if;

  if p_audit.action = 'event.cancelled' then
    if e.cancelled_at is null or e.ends_at <= now() then
      return;
    end if;
    v_kind := 'event.saved_cancelled';
    -- A queued "date changed" email about this event is moot now.
    update private.email_outbox set status = 'skipped', last_error = 'superseded by cancellation'
    where ref = e.id and kind = 'event.saved_rescheduled' and status = 'queued';
  else
    if e.status <> 'approved' or e.removed_at is not null then
      return;   -- not public: the baseline stays at what people last saw
    end if;
    select starts_at into v_prev from private.event_public_start where event_id = e.id;
    if v_prev is null and p_audit.action in ('event.edited', 'event.edited_unreviewed') then
      v_prev := (p_audit.before ->> 'starts_at')::timestamptz;   -- published before this table existed
    end if;
    insert into private.event_public_start (event_id, starts_at) values (e.id, e.starts_at)
    on conflict (event_id) do update set starts_at = excluded.starts_at;
    if v_prev is null or v_prev = e.starts_at or e.cancelled_at is not null or e.ends_at <= now() then
      return;
    end if;
    v_kind := 'event.saved_rescheduled';
  end if;

  v_footer := E'\n\n-- \nTechhub (techhub.exposition.lk). You get this email because you marked this event as '
    'Interested or Going. We only email you when such an event is canceled or its date changes. '
    'To stop, remove your mark on the event page.';

  for r in
    select x.user_id, x.kind from public.reactions x where x.event_id = e.id order by x.created_at
  loop
    if v_kind = 'event.saved_cancelled' then
      v_subject := 'Canceled: ' || e.title;
      v_body := 'The event "' || e.title || '", which you marked as ' || initcap(r.kind)
        || ', has been canceled. It was set for ' || private.email_when(e.starts_at) || ' (Sri Lanka time).'
        || E'\n\nDetails:\n' || c_site || '/e/' || e.slug;
    else
      v_subject := 'Date changed: ' || e.title;
      v_body := 'The date of "' || e.title || '", which you marked as ' || initcap(r.kind)
        || ', has changed. It now starts ' || private.email_when(e.starts_at) || ' (Sri Lanka time).'
        || E'\n\nDetails:\n' || c_site || '/e/' || e.slug;
      -- Several changes before the email goes out: one email with the latest date.
      update private.email_outbox
      set subject = left(v_subject, 200), body = left(v_body, 4500) || v_footer, audit_id = p_audit.id
      where ref = e.id and kind = v_kind and recipient_id = r.user_id and status = 'queued';
      continue when found;
    end if;
    perform private.queue_email(p_audit.id, v_kind, r.user_id, p_audit.actor_id, v_subject,
      left(v_body, 4500) || v_footer, 1::smallint, e.id);
  end loop;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Enqueue (latest definition: 20261220000000_status_emails_us_english.sql). Adds:
--   page.edit_approved / page.edit_rejected to the admin decisions (FR-MAIL-7),
--   page.member_added / page.owner_changed from any actor (FR-MAIL-8),
--   saved-event updates for every event audit row (FR-MAIL-9).
-- ------------------------------------------------------------------------------------------------
create or replace function private.audit_log_enqueue_email()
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
  v_page public.pages;
  v_role text;
  v_old_role text;
  v_actor text;
begin
  if new.target_table = 'events' then
    perform private.queue_saved_event_emails(new);
  end if;

  -- FR-MAIL-8: page roles. The person who added themselves (accepting a transfer) gets nothing.
  if new.action in ('page.member_added', 'page.owner_changed') then
    if new.actor_id is null then
      return null;
    end if;
    select * into v_page from public.pages where id = new.target_id::uuid;
    if not found then
      return null;
    end if;
    v_link := case when v_page.status = 'approved' then c_site || '/p/' || v_page.handle
                   else c_site || '/me/pages' end;
    if new.action = 'page.member_added' then
      v_to := (new.after ->> 'user_id')::uuid;
      v_role := new.after ->> 'role';
      v_old_role := new.before ->> 'role';
    else
      v_to := (new.after ->> 'to')::uuid;
      v_role := 'owner';
    end if;

    if v_role = 'admin' and v_old_role is null then
      select coalesce(nullif(btrim(p.display_name), ''), p.handle) || ' (@' || p.handle || ')' into v_actor
      from public.profiles p where p.id = new.actor_id;
      v_subject := 'You are now an admin of ' || v_page.name || ' on Techhub';
      v_body := coalesce(v_actor, 'A page owner') || ' added you as an admin of the page "' || v_page.name
        || '" on Techhub. Page admins can submit events from the page and manage its events.'
        || E'\n' || v_link
        || E'\n\nYour pages:\n' || c_site || '/me/pages'
        || E'\n\nIf you don''t know this page, reply to this email and we''ll look into it.';
    elsif v_role = 'owner' and v_old_role is distinct from 'owner' then
      v_subject := 'You are now an owner of ' || v_page.name || ' on Techhub';
      v_body := 'Ownership of the page "' || v_page.name || '" on Techhub was transferred to you. '
        || 'As an owner you can edit the page, add admins and submit events from it.'
        || E'\n' || v_link
        || E'\n\nYour pages:\n' || c_site || '/me/pages'
        || E'\n\nIf you didn''t expect this, reply to this email and we''ll look into it.';
    else
      return null;
    end if;
    perform private.queue_email(new.id, new.action, v_to, new.actor_id, v_subject,
      left(v_body, 4500) || E'\n\n-- \nTechhub (techhub.exposition.lk). You get this email because '
        || 'someone gave your Techhub account a role on a page. Questions: reply to this email.');
    return null;
  end if;

  if new.action not in (
       'page.approved', 'page.rejected', 'page.unpublished', 'page.verified', 'page.unverified',
       'page.edit_approved', 'page.edit_rejected',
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
    when 'page.edit_approved' then
      v_subject := 'Your changes to ' || v_name || ' are live';
      v_body := 'An admin approved the changes to your page "' || v_name || '". They are now live:'
        || E'\n' || v_link;
    when 'page.edit_rejected' then
      v_subject := 'Your changes to ' || v_name || ' were not approved';
      v_body := 'An admin did not approve the changes to your page "' || v_name || '". The page '
        || 'stays live as it was.'
        || coalesce(E'\n\nReason: ' || v_reason, '')
        || E'\n\nYou can edit the page and send the changes again:' || E'\n' || c_site || '/me/pages';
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
      v_subject := 'You are now an organizer on Techhub';
      v_body := 'An admin approved your organizer request for "' || v_name || '". You can now '
        || 'create a page for it; pages are reviewed before they go public.'
        || E'\n' || c_site || '/me/pages';
    when 'organiser_request.declined' then
      v_subject := 'Your organizer request was declined';
      v_body := 'An admin declined your organizer request for "' || v_name || '".'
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

-- ------------------------------------------------------------------------------------------------
-- FR-MAIL-10: welcome email, once per account, when onboarding completes (onboarded_at goes from
-- null to set; it can't be cleared). Plain text plus a branded HTML version.
-- ------------------------------------------------------------------------------------------------
create function private.profiles_queue_welcome()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  c_site constant text := 'https://techhub.exposition.lk';
  v_name text := nullif(btrim(new.display_name), '');
  v_greeting text;
  v_text text;
  v_html text;
  c_font constant text := 'font-family:Helvetica,Arial,sans-serif;';
  c_p constant text := 'margin:0 0 16px;font-size:16px;line-height:24px;color:#d4d4d8;';
begin
  if v_name = 'Techhub user' then
    v_name := null;
  end if;
  v_greeting := 'Welcome to Techhub' || coalesce(', ' || v_name, '');

  v_text := 'Hi' || coalesce(' ' || v_name, '') || E',\n\n'
    || 'Techhub is one place to discover every tech event in Sri Lanka: meetups, workshops, '
    || 'hackathons and conferences.' || E'\n\n'
    || 'A few things to try:' || E'\n'
    || '- Explore upcoming events: ' || c_site || '/explore' || E'\n'
    || '- Mark an event as Interested or Going. We''ll email you if it is canceled or its date changes.' || E'\n'
    || '- Follow the pages of the clubs and communities you care about: ' || c_site || '/pages' || E'\n'
    || '- Run events? Request an organizer account: ' || c_site || '/me/organiser' || E'\n\n'
    || 'See you at the next one,' || E'\n' || 'The Techhub team'
    || E'\n\n-- \nTechhub by Exposition (techhub.exposition.lk). You get this email once, because you '
    || 'just created a Techhub account. Questions: reply to this email.';

  v_html := '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
    || '<meta name="viewport" content="width=device-width,initial-scale=1">'
    || '<meta name="color-scheme" content="dark"><title>Welcome to Techhub</title></head>'
    || '<body style="margin:0;padding:0;background:#0c0c0c;">'
    || '<div style="display:none;max-height:0;overflow:hidden;">Every tech event in Sri Lanka, in one place.</div>'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#0c0c0c;">'
    || '<tr><td align="center" style="padding:32px 16px;">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
    || 'style="max-width:560px;background:#121212;border:1px solid #262626;border-radius:16px;">'
    || '<tr><td style="padding:32px 32px 0;' || c_font || '">'
    || '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
    || '<td style="vertical-align:middle;"><img src="' || c_site || '/icons/icon-192.png" width="40" height="40" '
    || 'alt="" style="display:block;border:0;border-radius:10px;"></td>'
    || '<td style="vertical-align:middle;padding-left:12px;' || c_font
    || 'font-size:18px;font-weight:500;color:#ffffff;">Techhub '
    || '<span style="color:#c9a25f;font-weight:400;font-size:14px;">by Exposition</span></td>'
    || '</tr></table></td></tr>'
    || '<tr><td style="padding:28px 32px 0;' || c_font || '">'
    || '<h1 style="margin:0 0 16px;font-size:26px;line-height:32px;font-weight:500;color:#ffffff;">'
    || private.html_escape(v_greeting) || '</h1>'
    || '<p style="' || c_p || '">Techhub is one place to discover every tech event in Sri Lanka: '
    || 'meetups, workshops, hackathons and conferences.</p>'
    || '<p style="' || c_p || 'color:#e8c896;">A few things to try</p>'
    || '<ul style="margin:0 0 24px;padding-left:20px;font-size:16px;line-height:24px;color:#d4d4d8;">'
    || '<li style="margin-bottom:8px;">Mark an event as <strong style="color:#ffffff;font-weight:500;">Interested</strong> '
    || 'or <strong style="color:#ffffff;font-weight:500;">Going</strong>. We''ll email you if it is canceled or its date changes.</li>'
    || '<li style="margin-bottom:8px;">Follow the <a href="' || c_site || '/pages" style="color:#c9a25f;">pages</a> '
    || 'of the clubs and communities you care about.</li>'
    || '<li>Run events? <a href="' || c_site || '/me/organiser" style="color:#c9a25f;">Request an organizer account</a>.</li>'
    || '</ul>'
    || '<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>'
    || '<td style="border-radius:999px;background:#c9a25f;">'
    || '<a href="' || c_site || '/explore" style="display:inline-block;padding:12px 24px;' || c_font
    || 'font-size:16px;font-weight:500;color:#1a140c;text-decoration:none;border-radius:999px;">Explore events</a>'
    || '</td></tr></table>'
    || '<p style="margin:28px 0 0;font-size:16px;line-height:24px;color:#d4d4d8;">See you at the next one,<br>The Techhub team</p>'
    || '</td></tr>'
    || '<tr><td style="padding:28px 32px 32px;' || c_font || '">'
    || '<p style="margin:0;padding-top:20px;border-top:1px solid #262626;font-size:12px;line-height:18px;color:#8a8a8a;">'
    || 'You get this email once, because you just created a Techhub account. Questions: reply to this email.<br>'
    || '<a href="' || c_site || '" style="color:#8a8a8a;">techhub.exposition.lk</a></p>'
    || '</td></tr></table></td></tr></table></body></html>';

  perform private.queue_email(null, 'welcome', new.id, null, v_greeting, v_text, 2::smallint, null,
    v_html, now() + interval '3 days');
  return null;
end;
$$;

create trigger profiles_queue_welcome after update of onboarded_at on public.profiles
  for each row when (old.onboarded_at is null and new.onboarded_at is not null and new.deleted_at is null)
  execute function private.profiles_queue_welcome();

-- ------------------------------------------------------------------------------------------------
-- Send (latest definition: 20261214010000_status_emails.sql). Changes: priority order with a
-- reserve for status emails, expiry of welcome and saved-event emails, optional HTML part.
-- The signature gains p_reserve, so the old function is dropped and the cron job keeps calling
-- private.send_queued_emails() with defaults.
-- ------------------------------------------------------------------------------------------------
drop function private.send_queued_emails(integer, integer);
create function private.send_queued_emails(
  p_batch integer default 20, p_daily_cap integer default 95, p_reserve integer default 20)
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

  -- 2. Drop what is no longer worth sending: expired emails (welcome) and saved-event emails
  -- about events that have ended or, for a date change, were canceled since.
  update private.email_outbox
  set status = 'skipped', last_error = 'expired'
  where status = 'queued' and expires_at < now();
  update private.email_outbox o
  set status = 'skipped', last_error = 'event ended, canceled or gone'
  where o.status = 'queued' and o.kind in ('event.saved_cancelled', 'event.saved_rescheduled')
    and not exists (select 1 from public.events e
                    where e.id = o.ref and e.ends_at > now() and e.removed_at is null
                      and (o.kind = 'event.saved_cancelled' or e.cancelled_at is null));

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

  -- 3. Post in priority order. Priority 0 may use the whole room; lower priorities leave the
  -- last p_reserve of the day's cap for status emails that come in later.
  for r in
    select o.id, o.recipient_id, o.subject, o.body, o.html, o.priority
    from private.email_outbox o
    where o.status = 'queued'
    order by o.priority, o.id
    limit least(p_batch, v_room)
    for update skip locked
  loop
    exit when r.priority > 0 and v_posted >= v_room - p_reserve;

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
      body := jsonb_strip_nulls(jsonb_build_object(
        'from', v_from,
        'to', jsonb_build_array(v_email),
        'reply_to', 'privacy@exposition.lk',
        'subject', r.subject,
        'text', r.body,
        'html', r.html)),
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

revoke execute on function
  private.email_when(timestamptz),
  private.html_escape(text),
  private.queue_email(bigint, text, uuid, uuid, text, text, smallint, uuid, text, timestamptz),
  private.queue_saved_event_emails(public.audit_log),
  private.profiles_queue_welcome(),
  private.send_queued_emails(integer, integer, integer)
from public, anon, authenticated;
