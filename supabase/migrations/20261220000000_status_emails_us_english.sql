-- US English for the organizer status emails (the site copy moved to US English). Only the two
-- organiser_request subjects/bodies change; the rest of the function is unchanged from
-- 20261214010000_status_emails.sql. Action keys, tables and routes keep their existing names.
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
