-- Account deletion (FR-LEGAL-3) and weekly orphaned-cover cleanup (NFR-COST-3).

-- ------------------------------------------------------------------------------------------------
-- Bugfix: events_before_update() re-pinned created_by to its old value on every update,
-- including the UPDATE that events.created_by's own `on delete set null` action performs when
-- the creator's profile is deleted. That made the FK action fail instead of anonymising the
-- event (23503 on events_created_by_fkey), blocking account deletion for anyone who had created
-- an event. created_by is not in the column grants on public.events (see 20261201050000), so no
-- app-level UPDATE can set it anyway; only this guard, which this re-adds for any value, not null.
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
  if new.created_by is not null then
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

-- ------------------------------------------------------------------------------------------------
-- FR-LEGAL-3: self-service account deletion.
--
-- Deletes auth.users, which cascades through the FKs the schema already has: public.profiles
-- (cascade) takes profile_private, institution_requests, reactions and page_follows with it
-- (all "on delete cascade"). public.events/.pages anonymise their submitted_by/created_by/
-- approved_by/created_by columns ("on delete set null") rather than disappearing, and
-- public.comments.author_id does the same, which is the "anonymises comments and submissions"
-- half of FR-LEGAL-3 — list_comments() below turns that into the literal "Deleted user" label.
--
-- One case the schema deliberately blocks: public.pages.owner_id is `not null` with no delete
-- action (ownership moves only through the transfer RPCs, FR-PAGE-4), so deleting while you own
-- a page would otherwise fail with a raw FK error. Checked here and reported as 'owns_page'.
-- ------------------------------------------------------------------------------------------------
create function public.delete_my_account()
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_handle text;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.pages where owner_id = v_uid) then
    raise exception 'owns_page' using errcode = 'P0001',
      detail = 'Transfer ownership of your page(s) before deleting your account.';
  end if;

  select handle into v_handle from public.profiles where id = v_uid;
  perform private.audit('account.deleted', 'profiles', v_uid::text, jsonb_build_object('handle', v_handle), null);
  delete from auth.users where id = v_uid;
end;
$$;

-- Comments by a now-deleted account show "Deleted user" (FR-LEGAL-3 acceptance) instead of the
-- null author_id/handle/display_name/avatar a plain left join gives once the profile is gone.
create or replace function public.list_comments(p_event_id uuid)
returns table (
  id uuid, parent_id uuid, author_id uuid, author_handle text, author_display_name text,
  author_avatar_url text, body text, hidden boolean, deleted boolean, created_at timestamptz,
  is_organiser boolean, is_admin boolean)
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
         case
           when c.deleted_at is not null then null
           when c.author_id is null then 'Deleted user'   -- author_id is set null only by account deletion
           else p.display_name
         end,
         case when c.deleted_at is null then p.avatar_url end,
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
-- NFR-COST-3: weekly cleanup of orphaned event covers. Run by the `cleanup-orphaned-covers.yml`
-- GitHub Actions schedule (a human-run tool, not a coding agent, per AGENTS.md rule 10) against
-- SUPABASE_DB_URL, the same direct-Postgres connection `supabase link`/`db push` already use.
-- `private`, so it is not reachable through the Data API; that script connects as the migration
-- owner, which bypasses schema grants the same way superuser psql access would.
--
-- p_bucket_id names the Storage bucket the future cover-upload flow (FR-SUB-6) writes to; no
-- bucket exists yet, so until then this safely finds nothing to delete.
-- ------------------------------------------------------------------------------------------------
create function private.cleanup_orphaned_covers(p_bucket_id text default 'covers')
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row record;
  v_count integer := 0;
begin
  -- Storage's own protect_delete trigger blocks a raw DELETE on storage.objects outside the
  -- Storage API unless this is set; storage.delete_lifecycle_objects() sets the same flag.
  perform set_config('storage.allow_delete_query', 'true', true);

  for v_row in
    select o.name, o.created_at
    from storage.objects o
    where o.bucket_id = p_bucket_id
      and o.created_at < now() - interval '48 hours'
      and not exists (select 1 from public.events e where e.cover_path = o.name)
  loop
    delete from storage.objects where bucket_id = p_bucket_id and name = v_row.name;
    perform private.audit('storage.orphaned_cover_deleted', 'storage.objects', v_row.name, null,
      jsonb_build_object('bucket_id', p_bucket_id, 'created_at', v_row.created_at));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on all functions in schema private, public from public;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.list_comments(uuid) to anon, authenticated;
