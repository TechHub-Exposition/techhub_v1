-- In-app notifications: admin decisions, page roles and ownership transfers (FR-NOTIF-2, #201).
--
-- A second AFTER INSERT trigger on public.audit_log, independent of
-- private.audit_log_enqueue_email (20261214010000_status_emails.sql, not touched here) so the two
-- can change on their own schedules. Writes through private.notify() (20261220015000).

create function private.audit_log_enqueue_notification()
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

  -- page.member_added: the user added as a page admin (not an owner - that comes through the
  -- transfer flow below, FR-PAGE-7).
  if new.action = 'page.member_added' then
    -- Only a new admin: not an owner, and not an existing member whose role changed (an owner
    -- demoted to admin was not "added"). Same rule as the FR-MAIL-8 email.
    if new.after ->> 'role' is distinct from 'admin' or new.before ->> 'role' is not null then
      return null;
    end if;
    v_to := nullif(new.after ->> 'user_id', '')::uuid;
    select p.name, '/p/' || p.handle into v_name, v_link from public.pages p where p.id = new.target_id::uuid;
    if v_to is not null and v_to <> new.actor_id and v_name is not null then
      perform private.notify(v_to, new.action, jsonb_build_object('name', v_name), v_link,
        null, new.target_id::uuid);
    end if;
    return null;
  end if;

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

create trigger audit_log_enqueue_notification after insert on public.audit_log
  for each row execute function private.audit_log_enqueue_notification();

revoke execute on all functions in schema private, public from public;
