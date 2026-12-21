-- In-app notifications: canceled or rescheduled events you reacted to (FR-NOTIF-3, #202).
--
-- A direct AFTER UPDATE trigger on public.events (not through audit_log, unlike #201's
-- admin-decision kinds): it needs old vs new starts_at, and the issue asks for one set-based
-- insert ... select from reactions, not private.notify in a per-row loop.

create function private.events_notify_reactors()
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

  insert into public.notifications (user_id, kind, params, link, event_id)
  select r.user_id, v_kind,
    jsonb_build_object('title', new.title, 'slug', new.slug,
      'old_starts_at', v_prev, 'new_starts_at', new.starts_at),
    '/e/' || new.slug, new.id
  from public.reactions r
  join public.profiles p on p.id = r.user_id and p.deleted_at is null
  where r.event_id = new.id
    and r.user_id is distinct from auth.uid();   -- not the editor's own reaction, if any

  return null;
end;
$$;

-- events_a_*: sorts before events_after_update (see the baseline comment above).
create trigger events_a_notify_reactors after update on public.events
  for each row execute function private.events_notify_reactors();

revoke execute on all functions in schema private, public from public;
