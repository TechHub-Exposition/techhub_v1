-- Event sections (DR-18..22, FR-TYPE-2..6, SEC-16): People and Schedule (T1), Organisations,
-- Prizes and FAQ/rules (T1.5). Reads follow the parent event's visibility; writes need event-owner
-- rights; row limits and re-review run in triggers.

create table public.event_people (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  role text not null check (role in ('speaker', 'instructor', 'judge', 'mentor', 'panelist', 'host')),
  title text check (char_length(title) <= 80),
  photo_path text check (private.is_storage_path(photo_path)),    -- T1.5
  link_url text check (private.is_https_url(link_url)),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.event_schedule (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (char_length(description) <= 500),
  track text check (char_length(track) <= 40),
  person_ids uuid[] not null default '{}' check (cardinality(person_ids) <= 20 and array_position(person_ids, null) is null),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  check (ends_at is null or ends_at > starts_at)
);

create table public.event_orgs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  kind text not null check (kind in ('sponsor', 'partner', 'exhibitor')),
  tier_label text check (char_length(tier_label) <= 24),
  logo_path text check (private.is_storage_path(logo_path)),
  link_url text check (private.is_https_url(link_url)),
  booth text check (char_length(booth) <= 40),
  slot_starts_at timestamptz,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.event_prizes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  place_label text not null check (char_length(btrim(place_label)) between 1 and 40),
  amount_lkr integer check (amount_lkr >= 0),
  description text check (char_length(description) <= 300),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.event_faq (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  kind text not null check (kind in ('faq', 'rule')),
  question text not null check (char_length(btrim(question)) between 1 and 200),
  answer text check (char_length(answer) <= 1000),
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.event_people enable row level security;
alter table public.event_schedule enable row level security;
alter table public.event_orgs enable row level security;
alter table public.event_prizes enable row level security;
alter table public.event_faq enable row level security;

create index event_people_event_idx on public.event_people (event_id, sort);
create index event_schedule_event_idx on public.event_schedule (event_id, starts_at);
create index event_orgs_event_idx on public.event_orgs (event_id, sort);
create index event_prizes_event_idx on public.event_prizes (event_id, sort);
create index event_faq_event_idx on public.event_faq (event_id, sort);

-- ------------------------------------------------------------------------------------------------
-- Before insert/update: row limits, section allowed for the type, schedule integrity
-- ------------------------------------------------------------------------------------------------
create function private.event_sections_before()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_event public.events;
  v_section text := case tg_table_name
    when 'event_people' then 'people' when 'event_schedule' then 'schedule'
    when 'event_orgs' then 'orgs' when 'event_prizes' then 'prizes' else 'faq' end;
  v_limit integer := case tg_table_name
    when 'event_people' then 50 when 'event_schedule' then 100
    when 'event_orgs' then 100 when 'event_prizes' then 20 else 30 end;
  v_count integer;
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.event_id := old.event_id;
    new.created_at := old.created_at;
  end if;
  -- Lock the parent so concurrent inserts can't overshoot the limit.
  select * into v_event from public.events where id = new.event_id for update;
  if tg_op = 'INSERT' then
    new.created_at := now();
    if not exists (select 1 from public.event_types
                   where slug = v_event.type and v_section = any (sections)) then
      raise exception 'section_not_allowed' using errcode = '22023';
    end if;
    execute format('select count(*) from public.%I where event_id = $1', tg_table_name)
      into v_count using new.event_id;
    if v_count >= v_limit then
      raise exception 'too_many_rows' using errcode = '22023', detail = format('%s max %s', v_section, v_limit);
    end if;
  end if;
  if tg_table_name = 'event_schedule' then
    -- FR-TYPE-3: slots inside the event; people from this event only.
    if (to_jsonb(new) ->> 'starts_at')::timestamptz < v_event.starts_at
       or (to_jsonb(new) ->> 'starts_at')::timestamptz > v_event.ends_at
       or coalesce((to_jsonb(new) ->> 'ends_at')::timestamptz, v_event.ends_at) > v_event.ends_at then
      raise exception 'schedule_outside_event' using errcode = '22023';
    end if;
    if exists (
      select 1 from jsonb_array_elements_text(to_jsonb(new) -> 'person_ids') as p (pid)
      where not exists (select 1 from public.event_people ep
                        where ep.id = p.pid::uuid and ep.event_id = new.event_id)) then
      raise exception 'person_not_in_event' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create trigger event_people_before before insert or update on public.event_people
  for each row execute function private.event_sections_before();
create trigger event_schedule_before before insert or update on public.event_schedule
  for each row execute function private.event_sections_before();
create trigger event_orgs_before before insert or update on public.event_orgs
  for each row execute function private.event_sections_before();
create trigger event_prizes_before before insert or update on public.event_prizes
  for each row execute function private.event_sections_before();
create trigger event_faq_before before insert or update on public.event_faq
  for each row execute function private.event_sections_before();

-- ------------------------------------------------------------------------------------------------
-- After change: re-review the parent event (FR-SUB-8, FR-VER-3) or log the unreviewed edit
-- ------------------------------------------------------------------------------------------------
create function private.event_sections_after()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_event_id uuid := coalesce(v_new ->> 'event_id', v_old ->> 'event_id')::uuid;
  v_event public.events;
  v_sensitive boolean;
  v_link_change boolean;
  v_rereview boolean;
begin
  if auth.uid() is null or private.is_admin() then
    return null;    -- admin and system edits publish; event-level audit covers admins' own edits
  end if;
  select * into v_event from public.events where id = v_event_id;
  if not found then
    return null;    -- the event itself is being deleted
  end if;

  v_link_change := (v_old ->> 'link_url') is distinct from (v_new ->> 'link_url');
  v_sensitive := case tg_table_name
    when 'event_people' then tg_op <> 'UPDATE'
      or (v_old ->> 'name') is distinct from (v_new ->> 'name')
      or (v_old ->> 'photo_path') is distinct from (v_new ->> 'photo_path')
      or v_link_change
    when 'event_schedule' then tg_op <> 'UPDATE'
      or (v_old ->> 'starts_at') is distinct from (v_new ->> 'starts_at')
      or (v_old ->> 'ends_at') is distinct from (v_new ->> 'ends_at')
    when 'event_orgs' then true
    when 'event_prizes' then true
    else false      -- FAQ/rules publish without review (DR-22)
  end;
  if tg_op = 'UPDATE' and v_old - 'sort' = v_new - 'sort' then
    return null;    -- reorder only
  end if;

  if v_event.status = 'rejected' then
    update public.events set status = 'pending' where id = v_event_id;    -- resubmission
    return null;
  end if;
  if v_event.status <> 'approved' then
    return null;
  end if;

  v_rereview := case
    when private.event_is_trusted(v_event.submitted_by, v_event.host_page_id) then v_link_change
    else v_sensitive
  end;
  perform private.audit(
    case when v_rereview then 'event.section_changed' else 'event.section_edited_unreviewed' end,
    'events', v_event_id::text,
    jsonb_build_object(tg_table_name, v_old), jsonb_build_object(tg_table_name, v_new));
  if v_rereview then
    insert into public.event_review (event_id, previous_snapshot)
    values (v_event_id, to_jsonb(v_event) - 'search')
    on conflict (event_id) do update set previous_snapshot = excluded.previous_snapshot, updated_at = now();
    perform private.set_audit_reason(tg_table_name || ' ' || lower(tg_op));
    update public.events set status = 'pending', auto_approved = false where id = v_event_id;
    perform private.set_audit_reason(null);
  end if;
  return null;
end;
$$;

create trigger event_people_after after insert or update or delete on public.event_people
  for each row execute function private.event_sections_after();
create trigger event_schedule_after after insert or update or delete on public.event_schedule
  for each row execute function private.event_sections_after();
create trigger event_orgs_after after insert or update or delete on public.event_orgs
  for each row execute function private.event_sections_after();
create trigger event_prizes_after after insert or update or delete on public.event_prizes
  for each row execute function private.event_sections_after();
create trigger event_faq_after after insert or update or delete on public.event_faq
  for each row execute function private.event_sections_after();

-- ------------------------------------------------------------------------------------------------
-- RLS: read when the parent event is visible to the caller (evaluated with the caller's RLS);
-- write with event-owner rights.
-- ------------------------------------------------------------------------------------------------
create policy event_people_read on public.event_people for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_id));
create policy event_people_insert on public.event_people for insert to authenticated
  with check (private.can_edit_event(event_id));
create policy event_people_update on public.event_people for update to authenticated
  using (private.can_edit_event(event_id)) with check (private.can_edit_event(event_id));
create policy event_people_delete on public.event_people for delete to authenticated
  using (private.can_edit_event(event_id));

create policy event_schedule_read on public.event_schedule for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_id));
create policy event_schedule_insert on public.event_schedule for insert to authenticated
  with check (private.can_edit_event(event_id));
create policy event_schedule_update on public.event_schedule for update to authenticated
  using (private.can_edit_event(event_id)) with check (private.can_edit_event(event_id));
create policy event_schedule_delete on public.event_schedule for delete to authenticated
  using (private.can_edit_event(event_id));

create policy event_orgs_read on public.event_orgs for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_id));
create policy event_orgs_insert on public.event_orgs for insert to authenticated
  with check (private.can_edit_event(event_id));
create policy event_orgs_update on public.event_orgs for update to authenticated
  using (private.can_edit_event(event_id)) with check (private.can_edit_event(event_id));
create policy event_orgs_delete on public.event_orgs for delete to authenticated
  using (private.can_edit_event(event_id));

create policy event_prizes_read on public.event_prizes for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_id));
create policy event_prizes_insert on public.event_prizes for insert to authenticated
  with check (private.can_edit_event(event_id));
create policy event_prizes_update on public.event_prizes for update to authenticated
  using (private.can_edit_event(event_id)) with check (private.can_edit_event(event_id));
create policy event_prizes_delete on public.event_prizes for delete to authenticated
  using (private.can_edit_event(event_id));

create policy event_faq_read on public.event_faq for select to anon, authenticated
  using (exists (select 1 from public.events e where e.id = event_id));
create policy event_faq_insert on public.event_faq for insert to authenticated
  with check (private.can_edit_event(event_id));
create policy event_faq_update on public.event_faq for update to authenticated
  using (private.can_edit_event(event_id)) with check (private.can_edit_event(event_id));
create policy event_faq_delete on public.event_faq for delete to authenticated
  using (private.can_edit_event(event_id));

revoke all on public.event_people, public.event_schedule, public.event_orgs, public.event_prizes,
  public.event_faq from anon, authenticated;
grant select on public.event_people, public.event_schedule, public.event_orgs, public.event_prizes,
  public.event_faq to anon, authenticated;
grant delete on public.event_people, public.event_schedule, public.event_orgs, public.event_prizes,
  public.event_faq to authenticated;
grant insert (event_id, name, role, title, photo_path, link_url, sort),
  update (name, role, title, photo_path, link_url, sort) on public.event_people to authenticated;
grant insert (event_id, starts_at, ends_at, title, description, track, person_ids, sort),
  update (starts_at, ends_at, title, description, track, person_ids, sort) on public.event_schedule to authenticated;
grant insert (event_id, name, kind, tier_label, logo_path, link_url, booth, slot_starts_at, sort),
  update (name, kind, tier_label, logo_path, link_url, booth, slot_starts_at, sort) on public.event_orgs to authenticated;
grant insert (event_id, place_label, amount_lkr, description, sort),
  update (place_label, amount_lkr, description, sort) on public.event_prizes to authenticated;
grant insert (event_id, kind, question, answer, sort),
  update (kind, question, answer, sort) on public.event_faq to authenticated;

revoke execute on all functions in schema private, public from public;
