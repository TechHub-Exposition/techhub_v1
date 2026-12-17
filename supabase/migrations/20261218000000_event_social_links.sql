-- Optional social media links on events, shown under the "Visit" button on the event page
-- (FR-SUB-1, FR-EVT-1, DR-6). Same shape and keys as pages.links (20261201040000_pages.sql) minus
-- `website`, which is the event's registration_url. https:// only, like every other user-supplied
-- link (P0 rule 8, private.is_https_url).
--
-- Public read: the table-level select on events already covers new columns.

alter table public.events
  add column social_links jsonb not null default '{}'::jsonb check (
    jsonb_typeof(social_links) = 'object'
    and (social_links - array['linkedin', 'facebook', 'instagram', 'x', 'youtube', 'github']) = '{}'::jsonb
    and private.is_https_url(social_links ->> 'linkedin', 300)
    and private.is_https_url(social_links ->> 'facebook', 300)
    and private.is_https_url(social_links ->> 'instagram', 300)
    and private.is_https_url(social_links ->> 'x', 300)
    and private.is_https_url(social_links ->> 'youtube', 300)
    and private.is_https_url(social_links ->> 'github', 300));

comment on column public.events.social_links is
  'Optional https:// social media links: {linkedin, facebook, instagram, x, youtube, github}.';

-- Submitters set it like any other content column (SEC-3: content columns only).
grant insert (social_links), update (social_links) on public.events to authenticated;

-- Social links are links: changing them on an approved event sends it back to review, for
-- verified owners too (FR-SUB-8, FR-VER-3). Same function as 20261211000000_page_members_roles.sql,
-- with social_links added to v_link_change.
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
     and not exists (
       select 1 from public.pages p
       join public.page_members m on m.page_id = p.id
       where p.id = new.host_page_id and m.user_id = v_uid and p.status = 'approved'
     ) then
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

  if new.mode is distinct from old.mode then
    if old.status = 'approved' and new.mode = 'online' and old.mode in ('in_person', 'hybrid') then
      new.previous_mode := old.mode;
    elsif new.mode in ('in_person', 'hybrid') then
      new.previous_mode := null;
    end if;
  end if;

  v_link_change :=
       new.registration_url is distinct from old.registration_url
    or new.registration_mode is distinct from old.registration_mode
    or new.online_url is distinct from old.online_url
    or new.photo_album_url is distinct from old.photo_album_url
    or new.social_links is distinct from old.social_links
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
      new.status := 'pending';
    elsif old.status = 'approved' and new.status = 'approved'
      and ((private.event_is_trusted(old.submitted_by, old.host_page_id) and v_link_change)
           or (not private.event_is_trusted(old.submitted_by, old.host_page_id) and v_sensitive)) then
      new.status := 'pending';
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


-- FR-ADM-11: an admin revert restores social_links too. Same function as
-- 20261206120000_admin_audit_and_revert.sql, with social_links added.
create or replace function public.revert_event_edit(p_audit_id bigint)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_target_id text;
  v_action text;
  v_before jsonb;
begin
  select target_id, action, before into v_target_id, v_action, v_before
  from public.audit_log
  where id = p_audit_id and target_table = 'events';
  if v_target_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Only edits of the events row itself. Section edits (event.section_edited_unreviewed) are also
  -- logged against target_table 'events', but their before/after is {"<section table>": row}, so
  -- jsonb_populate_record() below would change nothing and still log a revert. Auto-published
  -- events have no "before" at all. Both are refused rather than silently "reverted".
  if v_action not in ('event.edited_unreviewed', 'event.edited')
     or v_before is null
     or not (v_before ?| array['subtype', 'topics', 'title', 'summary', 'description_md', 'starts_at',
       'ends_at', 'mode', 'venue_name', 'address', 'city', 'online_url', 'registration_mode',
       'registration_url', 'price_lkr', 'capacity', 'tags', 'details', 'cover_path', 'host_page_id',
       'host_page_suggestion', 'host_institution_id', 'photo_album_url', 'social_links']) then
    raise exception 'nothing_to_revert' using errcode = '22023';
  end if;

  update public.events e set
    (subtype, topics, title, summary, description_md, starts_at, ends_at, mode, venue_name, address,
     city, online_url, registration_mode, registration_url, price_lkr, capacity, tags, details,
     cover_path, host_page_id, host_page_suggestion, host_institution_id, photo_album_url, social_links)
    = (select subtype, topics, title, summary, description_md, starts_at, ends_at, mode, venue_name,
              address, city, online_url, registration_mode, registration_url, price_lkr, capacity,
              tags, details, cover_path, host_page_id, host_page_suggestion, host_institution_id,
              photo_album_url, social_links
       from jsonb_populate_record(e, v_before))
  where e.id = v_target_id::uuid;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.audit('event.reverted', 'events', v_target_id, v_before);
end;
$$;

revoke execute on function public.revert_event_edit(bigint) from public, anon;
grant execute on function public.revert_event_edit(bigint) to authenticated;
