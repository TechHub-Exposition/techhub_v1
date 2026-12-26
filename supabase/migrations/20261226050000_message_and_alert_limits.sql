-- Limits for page admin messages, notifications and role alerts (FR-PAGE-7, FR-MAIL-8, FR-NOTIF-2,
-- FR-NOTIF-3, SEC-18). Functions are full copies of their latest definition; each section says what
-- changed.

-- ------------------------------------------------------------------------------------------------
-- 1. Page admins: a daily limit on add_page_member (latest definition: 20261211000000), and one
-- message per page and person every 30 days, sent once the page is approved.
-- ------------------------------------------------------------------------------------------------
create or replace function public.add_page_member(p_page_id uuid, p_handle text, p_role text default 'admin')
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target uuid;
  v_old_role text;
begin
  if v_uid is null or not (private.is_page_owner(p_page_id) or private.is_admin()) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role not in ('owner', 'admin') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  -- FR-PAGE-7: ownership offers use the two-step transfer (start_transfer/respond_transfer), so a
  -- page owner can only add admins. Site admins may still set an owner directly (FR-PAGE-6, -12).
  if p_role = 'owner' and not private.is_admin() then
    raise exception 'forbidden' using errcode = '42501', detail = 'owners are offered through a transfer';
  end if;

  -- FR-PAGE-7: at most 20 a day per owner. Techhub admins are exempt.
  if not private.is_admin() then
    perform pg_advisory_xact_lock(hashtextextended('page_members:' || v_uid::text, 0));
    if (select count(*) from public.audit_log
        where actor_id = v_uid and action = 'page.member_added' and at > now() - interval '1 day') >= 20 then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
  end if;

  select id into v_target
  from public.profiles
  where handle = lower(btrim(ltrim(btrim(p_handle), '@'))) and deleted_at is null;
  if v_target is null then
    raise exception 'not_found' using errcode = 'P0002', detail = 'member';
  end if;

  perform 1 from public.page_members where page_id = p_page_id for update;
  select role into v_old_role from public.page_members where page_id = p_page_id and user_id = v_target;
  -- A page always has at least one owner: demoting the last owner to admin is refused, the same
  -- rule remove_page_member applies.
  if v_old_role = 'owner' and p_role <> 'owner'
     and (select count(*) from public.page_members where page_id = p_page_id and role = 'owner') <= 1 then
    raise exception 'last_owner' using errcode = 'P0001', detail = 'A page must always have at least one owner.';
  end if;

  insert into public.page_members (page_id, user_id, role, added_by)
  values (p_page_id, v_target, p_role, v_uid)
  on conflict (page_id, user_id) do update set role = excluded.role, added_by = v_uid;

  perform private.audit(
    'page.member_added',
    'page_members',
    p_page_id::text,
    case when v_old_role is not null then jsonb_build_object('user_id', v_target, 'role', v_old_role) else null end,
    jsonb_build_object('user_id', v_target, 'role', p_role)
  );
  return v_target;
end;
$$;

create table private.page_admin_told (
  page_id uuid not null references public.pages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  told_at timestamptz not null default now(),
  primary key (page_id, user_id)
);
create index page_admin_told_user_idx on private.page_admin_told (user_id);
alter table private.page_admin_told enable row level security;
revoke all on private.page_admin_told from public, anon, authenticated, service_role;
-- Current page admins were told when they were added.
insert into private.page_admin_told (page_id, user_id)
select page_id, user_id from public.page_members where role = 'admin';

-- The email (FR-MAIL-8) and the notification (FR-NOTIF-2) for a new page admin.
create function private.tell_page_admin(p_page public.pages, p_user uuid, p_added_by uuid, p_audit_id bigint)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c_site constant text := 'https://techhub.exposition.lk';
  v_actor text;
begin
  if p_user is null or p_user = p_added_by then
    return;
  end if;
  insert into private.page_admin_told as t (page_id, user_id) values (p_page.id, p_user)
  on conflict (page_id, user_id) do update set told_at = now()
  where t.told_at < now() - interval '30 days';
  if not found then
    return;
  end if;

  select coalesce(nullif(btrim(p.display_name), ''), p.handle) || ' (@' || p.handle || ')' into v_actor
  from public.profiles p where p.id = p_added_by and p.deleted_at is null;
  perform private.queue_email(p_audit_id, 'page.member_added', p_user, p_added_by,
    'You are now an admin of ' || p_page.name || ' on Techhub',
    coalesce(v_actor, 'A page owner') || ' added you as an admin of the page "' || p_page.name
      || '" on Techhub. Page admins can submit events from the page and manage its events.'
      || E'\n' || c_site || '/p/' || p_page.handle
      || E'\n\nYour pages:\n' || c_site || '/me/pages'
      || E'\n\nIf you don''t know this page, reply to this email and we''ll look into it.'
      || E'\n\n-- \nTechhub (techhub.exposition.lk). You get this email because '
      || 'someone gave your Techhub account a role on a page. Questions: reply to this email.');
  perform private.notify(p_user, 'page.member_added', jsonb_build_object('name', p_page.name),
    '/p/' || p_page.handle, null, p_page.id);
end;
$$;

create function private.audit_log_tell_page_admins()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_page public.pages;
  r record;
begin
  select * into v_page from public.pages where id = new.target_id::uuid;
  if not found or v_page.status <> 'approved' then
    return null;   -- told when the page is approved
  end if;
  if new.action = 'page.member_added' then
    -- Only a new admin: not an owner, and not a member whose role changed. SQL changes tell nobody.
    if new.actor_id is not null and new.after ->> 'role' = 'admin' and new.before ->> 'role' is null then
      perform private.tell_page_admin(v_page, (new.after ->> 'user_id')::uuid, new.actor_id, new.id);
    end if;
  else
    for r in
      select m.user_id, m.added_by from public.page_members m
      where m.page_id = v_page.id and m.role = 'admin'
        and not exists (select 1 from private.page_admin_told t
                        where t.page_id = m.page_id and t.user_id = m.user_id)
    loop
      perform private.tell_page_admin(v_page, r.user_id, r.added_by, new.id);
    end loop;
  end if;
  return null;
end;
$$;
create trigger audit_log_tell_page_admins after insert on public.audit_log
  for each row when (new.action in ('page.member_added', 'page.approved'))
  execute function private.audit_log_tell_page_admins();

-- ------------------------------------------------------------------------------------------------
-- Latest definition: 20261220010000. The new-admin email moved to tell_page_admin().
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

    -- New page admins are told by private.tell_page_admin() instead.
    if v_role = 'owner' and v_old_role is distinct from 'owner' then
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
-- Latest definition: 20261220020000. The new-admin notification moved to tell_page_admin().
-- ------------------------------------------------------------------------------------------------
create or replace function private.audit_log_enqueue_notification()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(new.reason), '');
  v_to uuid;
  v_recipients uuid[];
  v_name text;
  v_link text;
  v_dedupe text;
  v_target_type text;
  v_target_id uuid;
  v_target_label text;
  v_from_user uuid;
  v_to_user uuid;
begin
  -- System changes (migrations, seed, CI) carry no actor and notify nobody.
  if new.actor_id is null then
    return null;
  end if;

  -- Every status-email kind (FR-MAIL-1): same recipients and exclusions, admin actor only,
  -- nothing for the admin's own items (private.notify's own deleted-profile skip covers that
  -- exclusion; the null/self check below covers the rest).
  if new.action in (
       'page.approved', 'page.rejected', 'page.unpublished', 'page.verified', 'page.unverified',
       'event.approved', 'event.rejected', 'event.unpublished',
       'organiser_request.approved', 'organiser_request.declined',
       'profile.verified', 'profile.unverified') then
    if not exists (select 1 from public.user_roles where user_id = new.actor_id and role = 'admin') then
      return null;
    end if;

    v_link := null;
    if new.target_table = 'pages' then
      select p.name, '/p/' || p.handle,
             array(select m.user_id from public.page_members m where m.page_id = p.id and m.role = 'owner')
      into v_name, v_link, v_recipients
      from public.pages p where p.id = new.target_id::uuid;
    elsif new.target_table = 'events' then
      select array[e.submitted_by], e.title, '/e/' || e.slug into v_recipients, v_name, v_link
      from public.events e where e.id = new.target_id::uuid;
    elsif new.target_table = 'organiser_requests' then
      select array[r.user_id], r.org_name into v_recipients, v_name
      from public.organiser_requests r where r.id = new.target_id::uuid;
      v_link := case new.action when 'organiser_request.approved' then '/me/pages' else '/me/organiser' end;
    elsif new.target_table = 'profiles' then
      select array[p.id], coalesce(p.display_name, p.handle), '/u/' || p.handle into v_recipients, v_name, v_link
      from public.profiles p where p.id = new.target_id::uuid;
    end if;

    if v_name is null or coalesce(cardinality(v_recipients), 0) = 0 then
      return null;
    end if;

    -- A rejected or unpublished page/event is no longer public, so /p/<handle> or /e/<slug> would
    -- 404 for its owner: send them to where they can see and resubmit it instead.
    if new.action in ('page.rejected', 'page.unpublished') then
      v_link := '/me/pages';
    elsif new.action in ('event.rejected', 'event.unpublished') then
      v_link := '/me/submissions';
    end if;

    -- unpublish_all writes one audit row per event, inside the same transaction: coalesce them
    -- into one notification per recipient, not one per event (FR-NOTIF-2, mirrors FR-MAIL-3).
    v_dedupe := case when new.action = 'event.unpublished'
      then new.action || ':' || pg_catalog.pg_current_xact_id()::text || ':' else null end;

    foreach v_to in array v_recipients loop
      continue when v_to is null or v_to = new.actor_id;
      perform private.notify(v_to, new.action,
        jsonb_strip_nulls(jsonb_build_object('name', v_name, 'reason', v_reason)),
        v_link,
        case when new.target_table = 'events' then new.target_id::uuid end,
        case when new.target_table = 'pages' then new.target_id::uuid end,
        v_dedupe || v_to::text);
    end loop;
    return null;
  end if;

  -- page.edit_approved / page.edit_rejected: every owner of the page (no email today).
  if new.action in ('page.edit_approved', 'page.edit_rejected') then
    select p.name, '/p/' || p.handle,
           array(select m.user_id from public.page_members m where m.page_id = p.id and m.role = 'owner')
    into v_name, v_link, v_recipients
    from public.pages p where p.id = new.target_id::uuid;
    if v_name is null then
      return null;
    end if;
    foreach v_to in array v_recipients loop
      continue when v_to is null or v_to = new.actor_id;
      perform private.notify(v_to, new.action,
        jsonb_strip_nulls(jsonb_build_object('name', v_name, 'reason', v_reason)), v_link,
        null, new.target_id::uuid);
    end loop;
    return null;
  end if;

  -- page.member_added is handled by private.tell_page_admin().

  -- transfer.started -> the recipient (they need to accept); transfer.accepted / .declined -> the
  -- sender. Pages and events, read from the ownership_transfers row the audit entry targets.
  if new.action in ('transfer.started', 'transfer.accepted', 'transfer.declined') then
    select t.target_type, t.target_id, t.target_label, t.from_user, t.to_user
    into v_target_type, v_target_id, v_target_label, v_from_user, v_to_user
    from public.ownership_transfers t where t.id = new.target_id::uuid;
    if not found then
      return null;
    end if;

    v_to := case new.action when 'transfer.started' then v_to_user else v_from_user end;
    if v_to is null or v_to = new.actor_id then
      return null;
    end if;

    v_link := case v_target_type when 'event' then '/me/submissions' else '/me/pages' end;
    perform private.notify(v_to, new.action, jsonb_build_object('name', v_target_label), v_link,
      case when v_target_type = 'event' then v_target_id end,
      case when v_target_type = 'page' then v_target_id end);
    return null;
  end if;

  -- page.owner_changed: private.apply_transfer writes this for every accepted page transfer, not
  -- only admin_reassign_page_owner's - but the ordinary self-service accept already notifies both
  -- sides above (transfer.started, then transfer.accepted), so reacting here too would duplicate
  -- it. respond_transfer's reason is always the fixed 'transfer <uuid>' placeholder
  -- (20261201070000_admin_and_transfers.sql); only an admin-written one means a real reassignment
  -- (admin_reassign_page_owner, or the older generic admin_transfer on a page target).
  if new.action = 'page.owner_changed' then
    if v_reason is null
       or v_reason ~ '^transfer [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return null;
    end if;
    select p.name, '/p/' || p.handle into v_name, v_link from public.pages p where p.id = new.target_id::uuid;
    if v_name is null then
      return null;
    end if;

    perform private.notify(nullif(new.before ->> 'from', '')::uuid, new.action,
      jsonb_build_object('name', v_name, 'reason', v_reason), v_link, null, new.target_id::uuid);
    perform private.notify(nullif(new.after ->> 'to', '')::uuid, new.action,
      jsonb_build_object('name', v_name, 'reason', v_reason), v_link, null, new.target_id::uuid);
    return null;
  end if;

  return null;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 2. Notifications keep a short copy of long reasons (latest definition: 20261220015000).
-- ------------------------------------------------------------------------------------------------
create or replace function private.notify(
  p_user_id uuid,
  p_kind text,
  p_params jsonb default '{}'::jsonb,
  p_link text default null,
  p_event_id uuid default null,
  p_page_id uuid default null,
  p_dedupe_key text default null
)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_params jsonb := coalesce(p_params, '{}'::jsonb);
  v_reason text := v_params ->> 'reason';
begin
  if p_user_id is null then
    return;
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id and deleted_at is null) then
    return;
  end if;

  -- params is limited in bytes, a reason only in characters, and Sinhala or Tamil letters take 3
  -- bytes each. Shorten the copy here; emails and the review screens keep the full reason.
  if octet_length(v_reason) > 1400 then
    while octet_length(v_reason) > 1400 loop
      v_reason := left(v_reason, char_length(v_reason) - ceil((octet_length(v_reason) - 1400) / 4.0)::integer);
    end loop;
    v_params := v_params || jsonb_build_object('reason', rtrim(v_reason) || '…');
  end if;

  insert into public.notifications (user_id, kind, params, link, event_id, page_id, dedupe_key)
  values (p_user_id, p_kind, v_params, p_link, p_event_id, p_page_id, p_dedupe_key)
  on conflict (user_id, dedupe_key) where dedupe_key is not null and read_at is null do nothing;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 3. One unread "rescheduled" notification per event and person (latest definition: 20261220030000).
-- ------------------------------------------------------------------------------------------------
create or replace function private.events_notify_reactors()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_kind text;
  v_prev timestamptz;
begin
  -- Cancel wins when a single edit both cancels and moves the date (one row, not two).
  if old.cancelled_at is null and new.cancelled_at is not null then
    if new.status <> 'approved' or new.ends_at <= now() then
      return null;
    end if;
    v_kind := 'event.cancelled_for_you';
    v_prev := old.starts_at;
  else
    if new.status <> 'approved' or new.removed_at is not null or new.cancelled_at is not null
       or new.ends_at <= now() then
      return null;   -- not public (pending re-review, rejected, removed) or no longer relevant
    end if;
    -- Compare with the start people last saw publicly, not with old.starts_at: an untrusted
    -- owner's date change sends the event back to pending (FR-SUB-9), so the new date only goes
    -- public when an admin re-approves it, on an update where old.starts_at already equals
    -- new.starts_at. private.event_public_start (20261220010000_more_status_emails.sql) is that
    -- baseline. It is moved forward by the audit_log trigger that events_after_update fires, so
    -- this trigger's name sorts before events_after_update and reads it first.
    select starts_at into v_prev from private.event_public_start where event_id = new.id;
    if v_prev is null and old.status = 'approved' then
      v_prev := old.starts_at;   -- published before the baseline table existed
    end if;
    if v_prev is null or v_prev = new.starts_at then
      return null;   -- any other field edit notifies no one
    end if;
    v_kind := 'event.rescheduled';
  end if;

  insert into public.notifications (user_id, kind, params, link, event_id, dedupe_key)
  select r.user_id, v_kind,
    jsonb_build_object('title', new.title, 'slug', new.slug,
      'old_starts_at', v_prev, 'new_starts_at', new.starts_at),
    '/e/' || new.slug, new.id,
    case when v_kind = 'event.rescheduled' then 'rescheduled:' || new.id::text end
  from public.reactions r
  join public.profiles p on p.id = r.user_id and p.deleted_at is null
  where r.event_id = new.id
    and r.user_id is distinct from auth.uid()    -- not the editor's own reaction, if any
  -- Further date changes update the unread row: newest date, and the oldest one the person knew.
  on conflict (user_id, dedupe_key) where dedupe_key is not null and read_at is null
  do update set created_at = now(), link = excluded.link,
    params = excluded.params
      || jsonb_build_object('old_starts_at', public.notifications.params -> 'old_starts_at');

  return null;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- 4. Changes to admins have their own alert limit (latest definitions: 20261221010000).
-- ------------------------------------------------------------------------------------------------
create or replace function private.alert_role_change(p_granted jsonb, p_removed jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  -- p_granted / p_removed: {"admin": 1, "organiser": 2}
  v_lines text[] := '{}'::text[];
  v_totals text;
  v_admin_granted boolean := coalesce((p_granted ->> 'admin')::integer, 0) > 0;
  v_admin_change boolean := p_granted ? 'admin' or p_removed ? 'admin';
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
    case when v_admin_change then 'admin_role_change' else 'role_change' end,
    case when v_admin_granted then 'Techhub: someone was made ADMIN' else 'Techhub: role change' end,
    array_to_string(v_lines, E'\n'),
    case when v_admin_granted then 5 else 4 end);
end;
$$;

create or replace function private.user_roles_alert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_granted jsonb := '{}';
  v_removed jsonb := '{}';
begin
  if tg_op = 'TRUNCATE' then
    perform private.send_ops_alert('admin_role_change', 'Techhub: ALL roles removed',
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

revoke execute on function
  private.tell_page_admin(public.pages, uuid, uuid, bigint),
  private.audit_log_tell_page_admins()
from public, anon, authenticated, service_role;
