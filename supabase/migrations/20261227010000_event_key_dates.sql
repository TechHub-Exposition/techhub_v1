-- Key dates (DR-34, FR-TYPE-18..21): milestones around an event, such as registration closing or
-- finalists announced. Unlike event_schedule they may fall before the event starts, and every
-- event type may have them. Reads follow the parent event; writes need event-owner rights (SEC-16).

create table public.event_key_dates (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null default 'other'
    check (kind in ('registration_opens', 'registration_closes', 'deadline', 'main_event', 'other')),
  title text not null check (char_length(btrim(title)) between 1 and 60 and title !~* '(https?://|javascript:|www\.)'),
  -- Without a time (has_time false) this is midnight in Sri Lanka and means the whole day.
  at timestamptz not null,
  has_time boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.event_key_dates enable row level security;

create index event_key_dates_event_idx on public.event_key_dates (event_id, at);
create unique index event_key_dates_single_kind_idx on public.event_key_dates (event_id, kind)
  where kind in ('registration_opens', 'registration_closes', 'main_event');

-- ------------------------------------------------------------------------------------------------
-- Before insert/update: row limit, date range, whole days in SLT, main event follows the event
-- ------------------------------------------------------------------------------------------------
create function private.event_key_dates_before()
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
    new.at := v_starts;
    new.has_time := true;
  elsif not new.has_time then
    new.at := date_trunc('day', new.at at time zone 'Asia/Colombo') at time zone 'Asia/Colombo';
  end if;
  if new.at < v_starts - interval '1 year' or new.at > v_ends + interval '1 year' then
    raise exception 'key_date_out_of_range' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger event_key_dates_before before insert or update on public.event_key_dates
  for each row execute function private.event_key_dates_before();

-- FR-SUB-8: publishes without re-review but audit-logged, like FAQ and the entry deadline in the type
-- details: extending a deadline must not take the event offline. A rejected event is resubmitted.
create trigger event_key_dates_after after insert or update or delete on public.event_key_dates
  for each row execute function private.event_sections_after();

-- The main event's date is the event's own start.
create function private.sync_main_event_key_date()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.event_key_dates set at = new.starts_at where event_id = new.id and kind = 'main_event';
  return null;
end;
$$;

create trigger events_sync_main_event_key_date after update of starts_at on public.events
  for each row when (old.starts_at is distinct from new.starts_at)
  execute function private.sync_main_event_key_date();

-- ------------------------------------------------------------------------------------------------
-- RLS and grants (SEC-16)
-- ------------------------------------------------------------------------------------------------
create policy event_key_dates_read on public.event_key_dates for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_id));
create policy event_key_dates_insert on public.event_key_dates for insert to authenticated
  with check (private.can_edit_event(event_id));
create policy event_key_dates_update on public.event_key_dates for update to authenticated
  using (private.can_edit_event(event_id)) with check (private.can_edit_event(event_id));
create policy event_key_dates_delete on public.event_key_dates for delete to authenticated
  using (private.can_edit_event(event_id));

revoke all on public.event_key_dates from anon, authenticated;
grant select on public.event_key_dates to anon, authenticated;
grant delete on public.event_key_dates to authenticated;
grant insert (event_id, kind, title, at, has_time), update (kind, title, at, has_time)
  on public.event_key_dates to authenticated;

revoke execute on function private.event_key_dates_before() from public;
revoke execute on function private.sync_main_event_key_date() from public;
