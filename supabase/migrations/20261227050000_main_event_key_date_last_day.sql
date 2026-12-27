-- The main event's key date ("Final", "Event day") is the event's last day, not its start (DR-34,
-- FR-TYPE-18). It has no time: the event's end says when it closes, not when the final begins.

create or replace function private.event_key_dates_before()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_starts timestamptz;
  v_ends timestamptz;
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.event_id := old.event_id;
    new.created_at := old.created_at;
  end if;
  -- Lock the parent so concurrent inserts can't overshoot the limit.
  select starts_at, ends_at into v_starts, v_ends from public.events where id = new.event_id for update;
  if tg_op = 'INSERT' then
    new.created_at := now();
    if (select count(*) from public.event_key_dates where event_id = new.event_id) >= 20 then
      raise exception 'too_many_rows' using errcode = '22023', detail = 'key_dates max 20';
    end if;
  end if;
  if new.kind = 'main_event' then
    -- An event that ends at midnight has its last day the day before.
    new.at := v_ends - interval '1 millisecond';
    new.has_time := false;
  end if;
  if not new.has_time then
    new.at := date_trunc('day', new.at at time zone 'Asia/Colombo') at time zone 'Asia/Colombo';
  end if;
  if new.at < v_starts - interval '1 year' or new.at > v_ends + interval '1 year' then
    raise exception 'key_date_out_of_range' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- The before trigger works out the date; this only has to touch the row.
create or replace function private.sync_main_event_key_date()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.event_key_dates set at = new.ends_at where event_id = new.id and kind = 'main_event';
  return null;
end;
$$;

drop trigger events_sync_main_event_key_date on public.events;
create trigger events_sync_main_event_key_date after update of starts_at, ends_at on public.events
  for each row when (old.starts_at is distinct from new.starts_at or old.ends_at is distinct from new.ends_at)
  execute function private.sync_main_event_key_date();

-- Move the rows stored so far. This is not an organizer's edit, so it must not log one or resubmit a
-- rejected event.
alter table public.event_key_dates disable trigger event_key_dates_after;
update public.event_key_dates set at = at where kind = 'main_event';
alter table public.event_key_dates enable trigger event_key_dates_after;
