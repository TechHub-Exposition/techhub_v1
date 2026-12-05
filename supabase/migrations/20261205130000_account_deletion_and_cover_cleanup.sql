-- Account deletion (FR-LEGAL-3) and weekly orphaned-cover cleanup (NFR-COST-3).

-- ------------------------------------------------------------------------------------------------
-- Bugfix, all three instances: events_before_update(), pages_before_update() and
-- articles_before() each unconditionally re-pin their table's "who made this" column
-- (created_by / created_by / author_id) to its old value on every update. That defeats the
-- column's own `on delete set null` FK action when the referenced profile is deleted, turning
-- account deletion into a raw FK violation (23503) for anyone who had created an event, created
-- a page, or authored an article.
--
-- The guard only skips re-pinning when the update is genuinely that FK action: new.<col> is null
-- AND the profile it used to point at is actually gone. Anything else (including some other way
-- new.<col> ends up null while the profile still exists) is still re-pinned — none of these
-- columns are in their table's app-level column grants anyway, so this is defense in depth, not
-- the primary guard.
--
-- articles_before() has a second-order bug from the same cause: the FK's cascade UPDATE runs as
-- the deleting (non-admin) user, so the unrelated "a non-admin changed an approved/rejected
-- article -> back to pending" rule would also fire on the author_id nulling alone. Narrowed to
-- only fire when author_id itself didn't change, which is also true for every ordinary edit
-- (author_id isn't grantable, so the client never changes it either).
-- ------------------------------------------------------------------------------------------------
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

  v_link_change :=
       new.registration_url is distinct from old.registration_url
    or new.registration_mode is distinct from old.registration_mode
    or new.online_url is distinct from old.online_url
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

create or replace function private.pages_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  new.id := old.id;
  new.created_at := old.created_at;
  if new.created_by is not null
     or exists (select 1 from public.profiles where id = old.created_by) then
    new.created_by := old.created_by;
  end if;
  if v_uid is not null and not private.is_admin() then
    if new.handle is distinct from old.handle and private.is_reserved_handle(new.handle) then
      raise exception 'reserved_handle' using errcode = '22023';
    end if;
    -- FR-PAGE-3: identity changes return an approved page to review; others publish and are logged.
    if old.status = 'approved' and new.status = 'approved' and (
         new.name is distinct from old.name
      or new.handle is distinct from old.handle
      or new.logo_path is distinct from old.logo_path
      or new.type is distinct from old.type
      or new.links is distinct from old.links
      or new.contact_email is distinct from old.contact_email) then
      new.status := 'pending';
      insert into public.page_review (page_id, previous_snapshot) values (old.id, to_jsonb(old))
      on conflict (page_id) do update set previous_snapshot = excluded.previous_snapshot, updated_at = now();
    elsif old.status = 'rejected' and new.status = 'rejected' then
      new.status := 'pending';   -- editing a rejected page resubmits it
    end if;
  end if;
  -- FR-VER-4: verification does not survive a change of hands.
  if new.owner_id is distinct from old.owner_id and old.verified then
    new.verified := false;
    new.reconfirm_verification := true;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.articles_before()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := private.is_admin();
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    if v_uid is not null then
      new.author_id := v_uid;
      new.status := case when v_admin then 'approved' else 'pending' end;
      new.published_at := case when v_admin then now() end;
    end if;
  else
    new.id := old.id;
    if new.author_id is not null
       or exists (select 1 from public.profiles where id = old.author_id) then
      new.author_id := old.author_id;
    end if;
    new.created_at := old.created_at;
    if old.published_at is not null then
      new.slug := old.slug;
    end if;
    if v_uid is not null and not v_admin and old.status in ('approved', 'rejected')
       and new.author_id is not distinct from old.author_id then
      new.status := 'pending';     -- same review flow as events (FR-ART-2)
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- FR-LEGAL-3: self-service account deletion.
--
-- Deletes auth.users, which cascades through the FKs the schema already has: public.profiles
-- (cascade) takes profile_private, institution_requests, reactions and page_follows with it
-- (all "on delete cascade"); page_members' user_id does the same. public.events/.pages anonymise
-- their submitted_by/created_by/approved_by columns and public.articles its author_id ("on
-- delete set null") rather than disappearing, and public.comments.author_id does the same, which
-- is the "anonymises comments and submissions" half of FR-LEGAL-3 — list_comments() below surfaces
-- that as an author_deleted flag the UI renders as "Deleted user" (UI-4: the label itself lives
-- in src/lib/messages/en.ts, not in SQL).
--
-- One case the schema deliberately blocks: public.pages.owner_id is `not null` with no delete
-- action (ownership moves only through the transfer RPCs, FR-PAGE-4), so deleting while you own
-- a page would otherwise fail with a raw FK error. Checked here and reported as 'owns_page'.
--
-- The audit row logs only the uid, not the handle: keeping a handle around in an append-only log
-- defeats the point of deleting the account (FR-LEGAL-3 / PDPA).
-- ------------------------------------------------------------------------------------------------
create function public.delete_my_account()
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.pages where owner_id = v_uid) then
    raise exception 'owns_page' using errcode = 'P0001',
      detail = 'Transfer ownership of your page(s) before deleting your account.';
  end if;

  perform private.audit('account.deleted', 'profiles', v_uid::text);
  delete from auth.users where id = v_uid;
end;
$$;

-- author_deleted replaces a hardcoded English label (UI-4): the app renders the message from
-- src/lib/messages/en.ts when this flag is set, instead of SQL deciding what the user reads.
-- Dropped first: the OUT parameter list changed, which `create or replace` can't do in place.
drop function if exists public.list_comments(uuid);
create function public.list_comments(p_event_id uuid)
returns table (
  id uuid, parent_id uuid, author_id uuid, author_handle text, author_display_name text,
  author_avatar_url text, author_deleted boolean, body text, hidden boolean, deleted boolean,
  created_at timestamptz, is_organiser boolean, is_admin boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_event public.events;
  v_page_owner uuid;
  v_admin boolean := private.is_admin();
begin
  select * into v_event from public.events where public.events.id = p_event_id;
  if v_event.id is null or not (v_event.status = 'approved' or private.can_edit_event(v_event.id)) then
    return;
  end if;
  select owner_id into v_page_owner from public.pages where public.pages.id = v_event.host_page_id;
  return query
  select c.id, c.parent_id,
         case when c.deleted_at is null then c.author_id end,
         case when c.deleted_at is null then p.handle end,
         case when c.deleted_at is null then p.display_name end,
         case when c.deleted_at is null then p.avatar_url end,
         c.deleted_at is null and c.author_id is null,   -- author_id is set null only by account deletion
         case when c.deleted_at is not null then null when c.hidden and not v_admin then null else c.body end,
         c.hidden, c.deleted_at is not null, c.created_at,
         c.deleted_at is null and coalesce(c.author_id = v_event.submitted_by or c.author_id = v_page_owner, false),
         c.deleted_at is null and exists (select 1 from public.user_roles ur
                                          where ur.user_id = c.author_id and ur.role = 'admin')
  from public.comments c
  left join public.profiles p on p.id = c.author_id
  where c.event_id = p_event_id
    and (c.deleted_at is null
         or exists (select 1 from public.comments r where r.parent_id = c.id and r.deleted_at is null))
  order by c.created_at, c.id
  limit 1000;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- NFR-COST-3: weekly deletion of orphaned event/page/article/sponsor images from Storage.
--
-- This function only SELECTs the candidates. Deleting a storage.objects row with SQL removes
-- just the metadata; the file stays in the backing store, still counts against the quota, and
-- can no longer be found by anything (Storage's protect_delete trigger exists specifically to
-- stop this). Actually freeing the file means going through the Storage API, which also removes
-- the metadata row — see scripts/cleanup-orphaned-covers.ts, run by
-- .github/workflows/cleanup-orphaned-covers.yml.
--
-- Checks every path column that can hold an upload under the same `<bucket-folder>/<uid>/<uuid>.
-- ext` convention (private.is_storage_path): events/articles covers, page logos/banners, event
-- org logos, event people photos — plus the cover/logo paths embedded in event_review's and
-- page_review's previous_snapshot, which can still be the one shown during re-review after a
-- newer upload replaced it. No upload flow (FR-SUB-6) exists yet, so right now every one of
-- these is empty and this safely finds nothing — it's here so NFR-COST-3 is covered once it ships.
--
-- A path column stores the bucket-folder, not just storage.objects.name: a cover upload policy
-- (see issue #9's event-covers bucket) scopes `name` to `<uid>/<uuid>.ext` so RLS can key off
-- `storage.foldername(name)`, and is_storage_path checks `'<bucket_id>/' || name` against that
-- same column. Matching o.name against the path column directly would make every live object
-- look orphaned (and get deleted) the moment uploads ship, since the prefix never lines up.
--
-- Scanning is restricted to an explicit bucket allowlist: without it, any future bucket whose
-- files aren't tracked by one of these columns (exports, OG images, anything else) would have
-- every object older than p_max_age deleted.
-- ------------------------------------------------------------------------------------------------
create function private.list_orphaned_covers(p_max_age interval default '48 hours')
returns table (bucket_id text, name text, bucket_total bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_allowed_buckets text[] := array['event-covers'];
begin
  return query
  select o.bucket_id, o.name,
         -- For the script's safety cap: storage_cleanup has no grant on storage.objects, so it
         -- can't count a bucket itself.
         (select count(*) from storage.objects t where t.bucket_id = o.bucket_id)
  from storage.objects o
  where o.bucket_id = any(v_allowed_buckets)
    and o.created_at < now() - p_max_age
    and not exists (select 1 from public.events e
                    where e.cover_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.articles a
                    where a.cover_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.pages pg
                    where pg.logo_path = o.bucket_id || '/' || o.name
                       or pg.banner_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.event_orgs eo
                    where eo.logo_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.event_people ep
                    where ep.photo_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.event_review er
                    where er.previous_snapshot ->> 'cover_path' = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.page_review pr
                    where pr.previous_snapshot ->> 'logo_path' = o.bucket_id || '/' || o.name
                       or pr.previous_snapshot ->> 'banner_path' = o.bucket_id || '/' || o.name);
end;
$$;

-- Narrow wrapper so the cleanup job can log exactly this one kind of event, not any action
-- against any target: granting private.audit() itself would let whoever holds the
-- storage_cleanup credential forge an arbitrary audit_log row.
create function private.log_orphaned_cover_deleted(p_bucket_id text, p_name text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.audit('storage.orphaned_cover_deleted', 'storage.objects', p_name, null,
    jsonb_build_object('bucket_id', p_bucket_id));
end;
$$;

-- Dedicated, minimal-privilege role for the weekly cleanup job in place of the full migration-
-- owner SUPABASE_DB_URL connection deploy.yml and scripts/seed-import.ts use: both functions it
-- can call are `security definer`, so it needs no table grants of its own, only EXECUTE on these
-- two. No login password is set here (that's a secret); the lead sets one out of band, same as
-- every other prod credential (docs/setup-accounts.md), and that connection string becomes the
-- `SUPABASE_DB_URL` secret in a new `storage-cleanup` GitHub environment — deliberately not
-- `production`, whose required-reviewer rule would leave every scheduled run waiting forever.
-- (See docs/setup-accounts.md for the branch restriction this environment also needs.)
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'storage_cleanup') then
    create role storage_cleanup with login;
  end if;
end;
$$;
grant usage on schema private to storage_cleanup;
grant execute on function private.list_orphaned_covers(interval) to storage_cleanup;
grant execute on function private.log_orphaned_cover_deleted(text, text) to storage_cleanup;

revoke execute on all functions in schema private, public from public;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.list_comments(uuid) to anon, authenticated;
