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
begin
  -- Only an edit to an event that stays approved; a status change (e.g. pending -> approved, or
  -- an admin unpublish) is a different kind of change and not what reactors signed up to hear
  -- about here. Cancel wins when a single edit both cancels and moves the date (one row, not two).
  if old.status <> 'approved' or new.status <> 'approved' then
    return null;
  elsif old.cancelled_at is null and new.cancelled_at is not null then
    v_kind := 'event.cancelled_for_you';
  elsif new.starts_at is distinct from old.starts_at then
    v_kind := 'event.rescheduled';
  else
    return null;   -- any other field edit notifies no one
  end if;

  insert into public.notifications (user_id, kind, params, link, event_id)
  select r.user_id, v_kind,
    jsonb_build_object('title', new.title, 'slug', new.slug,
      'old_starts_at', old.starts_at, 'new_starts_at', new.starts_at),
    '/e/' || new.slug, new.id
  from public.reactions r
  join public.profiles p on p.id = r.user_id and p.deleted_at is null
  where r.event_id = new.id
    and r.user_id is distinct from auth.uid();   -- not the editor's own reaction, if any

  return null;
end;
$$;

create trigger events_after_update_notify_reactors after update on public.events
  for each row execute function private.events_notify_reactors();

revoke execute on all functions in schema private, public from public;
