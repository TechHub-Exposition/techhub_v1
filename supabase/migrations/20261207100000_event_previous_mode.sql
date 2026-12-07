-- EventMovedOnline (FR-SEO-11): remember the mode an approved event had before it moved online,
-- like previous_starts_at does for EventRescheduled. The JSON-LD builder needs it to tell a
-- "moved online" event from one that was always online.
--
-- Read access comes from the existing table-level select grant (anon, authenticated). The column
-- has no insert/update grant, so only this trigger writes it (SEC-3), and there is no new table,
-- so no new RLS. The insert trigger never sets it, so new events start with null.

alter table public.events
  add column previous_mode text check (previous_mode in ('in_person', 'online', 'hybrid'));

comment on column public.events.previous_mode is
  'Mode before an approved event moved online (in_person or hybrid). Null otherwise. Set by the update trigger only.';

-- Same function as 20261206100000_event_photo_album_url.sql, plus the previous_mode block.
create or replace function private.events_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := private.is_admin();
  v_link_change boolean;
  v_sensitive boolean;
  v_content_change boolean;
begin
  new.id := old.id;
  if new.created_by is not null
     or exists (select 1 from public.profiles where id = old.created_by) then
    new.created_by := old.created_by;
  end if;
  new.created_at := old.created_at;

  if v_uid is not null and not v_admin
     and new.host_page_id is distinct from old.host_page_id and new.host_page_id is not null
     and not exists (select 1 from public.pages
                     where id = new.host_page_id and owner_id = v_uid and status = 'approved') then
    raise exception 'forbidden' using errcode = '42501', detail = 'host page not owned';
  end if;

  if old.approved_at is not null then
    new.slug := old.slug;
  elsif new.title is distinct from old.title or new.starts_at is distinct from old.starts_at then
    new.slug := private.event_slug(new.title, new.starts_at, new.id);
  end if;

  if old.status = 'approved' and new.starts_at is distinct from old.starts_at then
    new.previous_starts_at := old.starts_at;
  end if;

  -- FR-SEO-11: moving an approved event online is reported as EventMovedOnline. Moving it back
  -- to a physical or hybrid format clears the marker. Clients cannot write this column (no grant).
  if new.mode is distinct from old.mode then
    if old.status = 'approved' and new.mode = 'online' and old.mode in ('in_person', 'hybrid') then
      new.previous_mode := old.mode;
    else
      new.previous_mode := null;
    end if;
  end if;

  v_link_change :=
       new.registration_url is distinct from old.registration_url
    or new.registration_mode is distinct from old.registration_mode
    or new.online_url is distinct from old.online_url
    or new.photo_album_url is distinct from old.photo_album_url
    or new.host_page_id is distinct from old.host_page_id
    or private.url_set(new.description_md) is distinct from private.url_set(old.description_md)
    or private.url_set(new.details::text) is distinct from private.url_set(old.details::text);
  v_sensitive := v_link_change
    or new.title is distinct from old.title
    or new.type is distinct from old.type
    or new.subtype is distinct from old.subtype
    or new.starts_at is distinct from old.starts_at
    or new.ends_at is distinct from old.ends_at
    or new.mode is distinct from old.mode
    or new.venue_name is distinct from old.venue_name
    or new.address is distinct from old.address
    or new.city is distinct from old.city
    or new.host_institution_id is distinct from old.host_institution_id
    or new.cover_path is distinct from old.cover_path
    or new.price_lkr is distinct from old.price_lkr;
  v_content_change := v_sensitive
    or new.summary is distinct from old.summary
    or new.description_md is distinct from old.description_md
    or new.tags is distinct from old.tags
    or new.topics is distinct from old.topics
    or new.capacity is distinct from old.capacity
    or new.details is distinct from old.details
    or new.host_page_suggestion is distinct from old.host_page_suggestion;

  if v_uid is not null and not v_admin and v_content_change then
    if old.status = 'rejected' and new.status = 'rejected' then
      new.status := 'pending';                                 -- resubmission
    elsif old.status = 'approved' and new.status = 'approved'
      and ((private.event_is_trusted(old.submitted_by, old.host_page_id) and v_link_change)
           or (not private.event_is_trusted(old.submitted_by, old.host_page_id) and v_sensitive)) then
      new.status := 'pending';                                 -- re-review
      new.auto_approved := false;
      insert into public.event_review (event_id, previous_snapshot)
      values (old.id, to_jsonb(old) - 'search')
      on conflict (event_id) do update set previous_snapshot = excluded.previous_snapshot, updated_at = now();
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

-- Insert: like previous_starts_at, a user-created event never starts with previous_mode set.
-- There is no insert grant on the column, so this is defence in depth. A separate trigger keeps
-- the large events_before_insert() untouched; it fires after events_b_before_insert (name order).
-- Migrations, seed and the CI import (no JWT) keep the value they insert, as for previous_starts_at.
create function private.events_reset_previous_mode()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.previous_mode := null;
  end if;
  return new;
end;
$$;
revoke execute on function private.events_reset_previous_mode() from public;

create trigger events_c_reset_previous_mode before insert on public.events
  for each row execute function private.events_reset_previous_mode();
