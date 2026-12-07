-- Track prior attendance mode when an approved event moves online (FR-SEO-11, issue #98).
-- Parallels events.previous_starts_at for EventRescheduled: JSON-LD uses previous_mode to emit
-- EventMovedOnline when an approved in_person or hybrid event transitions to online.

alter table public.events
  add column previous_mode text check (previous_mode in ('in_person', 'online', 'hybrid'));

comment on column public.events.previous_mode is
  'Prior attendance mode recorded when an approved in_person/hybrid event moves online (FR-SEO-11).';

-- Same as 20261201050000_events.sql, with previous_mode reset next to previous_starts_at.
create or replace function private.events_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := private.is_admin();
  v_page public.pages;
  v_trusted boolean;
begin
  new.created_at := now();
  new.updated_at := now();

  if new.host_page_id is not null then
    select * into v_page from public.pages where id = new.host_page_id;
    if v_uid is not null and not v_admin
       and (v_page.owner_id is distinct from v_uid or v_page.status is distinct from 'approved') then
      raise exception 'forbidden' using errcode = '42501', detail = 'host page not owned';
    end if;
    -- FR-PAGE-3: a page linked to an institution makes its events default to that institution.
    if new.host_institution_id is null then
      new.host_institution_id := v_page.institution_id;
    end if;
  end if;

  if v_uid is null then
    -- Migrations, seed and the CI import: values are trusted, but slugs are still generated.
    if new.slug is null then
      new.slug := private.event_slug(new.title, new.starts_at, new.id);
    end if;
    return new;
  end if;

  new.slug := private.event_slug(new.title, new.starts_at, new.id);
  new.submitted_by := v_uid;
  new.created_by := v_uid;
  new.status := 'pending';
  new.auto_approved := false;
  new.approved_by := null;
  new.approved_at := null;
  new.cancelled_at := null;
  new.removed_at := null;
  new.previous_starts_at := null;
  new.previous_mode := null;

  if v_admin then
    -- FR-ADM-4: admin-created events are approved.
    new.status := 'approved';
    new.approved_by := v_uid;
    new.approved_at := now();
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('events:' || v_uid::text, 0));
  if (select count(*) from public.events
      where created_by = v_uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  -- FR-VER-2: verified account ("Just me") or verified page owned by the submitter, at most
  -- 5 auto-published events per day per account and per page.
  v_trusted := private.event_is_trusted(v_uid, new.host_page_id)
    and (select count(*) from public.events
         where created_by = v_uid and auto_approved and created_at > now() - interval '1 day') < 5
    and (new.host_page_id is null
         or (select count(*) from public.events
             where host_page_id = new.host_page_id and auto_approved
               and created_at > now() - interval '1 day') < 5);
  if v_trusted then
    new.status := 'approved';
    new.auto_approved := true;
    new.approved_at := now();
  end if;
  return new;
end;
$$;

-- Same as 20261206100000_event_photo_album_url.sql, tracking previous_mode next to previous_starts_at.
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

  if old.status = 'approved' and new.mode is distinct from old.mode then
    if old.mode in ('in_person', 'hybrid') and new.mode = 'online' then
      new.previous_mode := old.mode;
    elsif old.mode = 'online' and new.mode in ('in_person', 'hybrid') then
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

revoke execute on function private.events_before_insert(), private.events_before_update() from public;
