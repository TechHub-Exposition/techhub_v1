-- FR-PAGE-3 (lead, 2026-12-17): an approved page stays live while an owner's identity edit waits for
-- review. Before this, changing an approved page's name, handle, logo, type, links or contact email
-- set it back to `pending`, which hid it from visitors until an admin approved it again.
--
-- Now pages_before_update keeps the live values and stores the owner's changes in
-- page_review.proposed (only the identity columns that differ from the live row). An admin applies
-- them with approve_page_edit() or drops them with reject_page_edit(). Description, banner and city
-- still publish immediately. Pending and rejected pages are unchanged: owners edit them directly.

alter table public.page_review
  add column proposed jsonb check (proposed is null or jsonb_typeof(proposed) = 'object'),
  add column proposed_by uuid references public.profiles (id) on delete set null,
  add column proposed_at timestamptz,
  add column proposal_rejection_reason text check (char_length(proposal_rejection_reason) <= 1000);

create index page_review_proposed_idx on public.page_review (proposed_at) where proposed is not null;

-- ------------------------------------------------------------------------------------------------
-- Validation: proposed values are not written to public.pages until approval, so the table's CHECK
-- constraints don't see them. Check the same rules here, so a bad proposal fails when it's made.
-- ------------------------------------------------------------------------------------------------
create function private.page_identity_valid(p_page public.pages)
returns boolean
language sql stable set search_path = ''
as $$
  select p_page.handle ~ '^[a-z0-9_]{3,30}$'
    and char_length(btrim(p_page.name)) between 2 and 80
    and p_page.type in ('university_club', 'company', 'community', 'event_series')
    and private.is_storage_path(p_page.logo_path)
    and jsonb_typeof(p_page.links) = 'object'
    and (p_page.links - array['website', 'linkedin', 'facebook', 'instagram', 'x', 'youtube', 'github']) = '{}'::jsonb
    and private.is_https_url(p_page.links ->> 'website', 300) and private.is_https_url(p_page.links ->> 'linkedin', 300)
    and private.is_https_url(p_page.links ->> 'facebook', 300) and private.is_https_url(p_page.links ->> 'instagram', 300)
    and private.is_https_url(p_page.links ->> 'x', 300) and private.is_https_url(p_page.links ->> 'youtube', 300)
    and private.is_https_url(p_page.links ->> 'github', 300)
    and (p_page.contact_email is null
      or (char_length(p_page.contact_email) <= 254 and p_page.contact_email ~ '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$'));
$$;

-- ------------------------------------------------------------------------------------------------
-- Trigger (latest definition: 20261211000000_page_members_roles.sql)
-- ------------------------------------------------------------------------------------------------
create or replace function private.pages_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  c_identity constant text[] := array['name', 'handle', 'logo_path', 'type', 'links', 'contact_email'];
  v_old jsonb;
  v_new jsonb;
  v_proposed jsonb;
  v_previous jsonb;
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
    if old.status = 'approved' and new.status = 'approved' then
      -- The proposal is the owner's identity columns that differ from the live row. Saving the
      -- live values back withdraws it.
      v_old := to_jsonb(old);
      v_new := to_jsonb(new);
      select coalesce(jsonb_object_agg(k, v_new -> k), '{}'::jsonb) into v_proposed
      from unnest(c_identity) as k
      where (v_new -> k) is distinct from (v_old -> k);

      select pr.proposed into v_previous from public.page_review pr where pr.page_id = old.id;

      if v_proposed <> '{}'::jsonb then
        if not private.page_identity_valid(new) then
          raise exception 'invalid_page_edit' using errcode = '23514';
        end if;
        if new.handle <> old.handle and exists (select 1 from public.pages where handle = new.handle and id <> old.id) then
          raise exception 'duplicate key value violates unique constraint "pages_handle_key"' using errcode = '23505';
        end if;
      end if;

      if v_proposed is distinct from coalesce(v_previous, '{}'::jsonb) then
        insert into public.page_review (page_id, proposed, proposed_by, proposed_at, proposal_rejection_reason)
        values (old.id, nullif(v_proposed, '{}'::jsonb), v_uid, case when v_proposed <> '{}'::jsonb then now() end, null)
        on conflict (page_id) do update set
          proposed = excluded.proposed,
          proposed_by = excluded.proposed_by,
          proposed_at = excluded.proposed_at,
          proposal_rejection_reason = null,
          updated_at = now();
        perform private.audit(
          case when v_proposed = '{}'::jsonb then 'page.edit_withdrawn' else 'page.edit_proposed' end,
          'pages', old.id::text,
          (select coalesce(jsonb_object_agg(k, v_old -> k), '{}'::jsonb) from jsonb_object_keys(v_proposed) as k),
          nullif(v_proposed, '{}'::jsonb));
      end if;

      -- The live page keeps its current identity until an admin approves the proposal.
      new.name := old.name;
      new.handle := old.handle;
      new.logo_path := old.logo_path;
      new.type := old.type;
      new.links := old.links;
      new.contact_email := old.contact_email;
    elsif old.status = 'rejected' and new.status = 'rejected' then
      new.status := 'pending';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- RPCs: admins apply or drop a proposal.
-- ------------------------------------------------------------------------------------------------
create function public.approve_page_edit(p_page_id uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_proposed jsonb;
begin
  select proposed into v_proposed from public.page_review where page_id = p_page_id for update;
  if v_proposed is null then
    raise exception 'no_proposal' using errcode = 'P0001';
  end if;

  -- As an admin this update skips the proposal path; pages_after_update audits it as page.edited
  -- and adds the slug redirect when the handle changes.
  update public.pages set
    name = case when v_proposed ? 'name' then v_proposed ->> 'name' else name end,
    handle = case when v_proposed ? 'handle' then v_proposed ->> 'handle' else handle end,
    logo_path = case when v_proposed ? 'logo_path' then v_proposed ->> 'logo_path' else logo_path end,
    type = case when v_proposed ? 'type' then v_proposed ->> 'type' else type end,
    links = case when v_proposed ? 'links' then v_proposed -> 'links' else links end,
    contact_email = case when v_proposed ? 'contact_email' then v_proposed ->> 'contact_email' else contact_email end
  where id = p_page_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  update public.page_review
  set proposed = null, proposed_by = null, proposed_at = null, proposal_rejection_reason = null, updated_at = now()
  where page_id = p_page_id;
  perform private.audit('page.edit_approved', 'pages', p_page_id::text, null, v_proposed);
end;
$$;

create function public.reject_page_edit(p_page_id uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_reason text := private.require_reason(p_reason);
  v_proposed jsonb;
begin
  select proposed into v_proposed from public.page_review where page_id = p_page_id for update;
  if v_proposed is null then
    raise exception 'no_proposal' using errcode = 'P0001';
  end if;
  update public.page_review
  set proposed = null, proposed_by = null, proposed_at = null, proposal_rejection_reason = v_reason, updated_at = now()
  where page_id = p_page_id;
  perform private.audit('page.edit_rejected', 'pages', p_page_id::text, v_proposed, null, v_reason);
end;
$$;

-- The admin page list carries each page's proposal (latest definition: 20261211000000).
drop function public.admin_list_pages(text);
create function public.admin_list_pages(p_status text default null)
returns table (page public.pages, owner_handle text, proposed jsonb, proposed_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select p,
    (
      select pr.handle
      from public.page_members m
      join public.profiles pr on pr.id = m.user_id
      where m.page_id = p.id and m.role = 'owner'
      order by m.created_at asc
      limit 1
    ),
    rv.proposed,
    rv.proposed_at
  from public.pages p
  left join public.page_review rv on rv.page_id = p.id
  where p_status is null or p.status = p_status
     or (p_status = 'reconfirm' and p.reconfirm_verification)
     or (p_status = 'edits' and rv.proposed is not null)
  order by (rv.proposed is null), p.created_at;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Cover cleanup must not delete a proposed logo (latest definition: 20261213010000_series_editions).
-- ------------------------------------------------------------------------------------------------
create or replace function private.list_orphaned_covers(p_max_age interval default '48 hours')
returns table (bucket_id text, name text, bucket_total bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_allowed_buckets text[] := array['event-covers', 'page-logos'];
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
    and not exists (select 1 from public.series_editions se
                    where se.cover_path = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.event_review er
                    where er.previous_snapshot ->> 'cover_path' = o.bucket_id || '/' || o.name)
    and not exists (select 1 from public.page_review pr
                    where pr.previous_snapshot ->> 'logo_path' = o.bucket_id || '/' || o.name
                       or pr.previous_snapshot ->> 'banner_path' = o.bucket_id || '/' || o.name
                       or pr.proposed ->> 'logo_path' = o.bucket_id || '/' || o.name);
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Privileges
-- ------------------------------------------------------------------------------------------------
revoke execute on function
  private.page_identity_valid(public.pages),
  public.approve_page_edit(uuid),
  public.reject_page_edit(uuid, text),
  public.admin_list_pages(text)
  from public, anon, authenticated;
grant execute on function
  public.approve_page_edit(uuid),
  public.reject_page_edit(uuid, text),
  public.admin_list_pages(text)
  to authenticated;
