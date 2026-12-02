-- Pages (DR-5, DR-23; FR-PAGE-1..6), plus the T2 tables page_members (DR-12) and page_follows
-- (DR-13) in minimal form so later work only adds to them.

create table public.pages (
  id uuid primary key default gen_random_uuid(),
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,30}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  type text not null check (type in ('university_club', 'company', 'community', 'event_series')),
  description text not null check (char_length(btrim(description)) between 1 and 300),
  logo_path text check (private.is_storage_path(logo_path)),
  banner_path text check (private.is_storage_path(banner_path)),
  institution_id uuid references public.institutions (id) on delete set null,   -- admin-only
  links jsonb not null default '{}'::jsonb check (
    jsonb_typeof(links) = 'object'
    and (links - array['website', 'linkedin', 'facebook', 'instagram', 'x', 'youtube', 'github']) = '{}'::jsonb
    and private.is_https_url(links ->> 'website', 300) and private.is_https_url(links ->> 'linkedin', 300)
    and private.is_https_url(links ->> 'facebook', 300) and private.is_https_url(links ->> 'instagram', 300)
    and private.is_https_url(links ->> 'x', 300) and private.is_https_url(links ->> 'youtube', 300)
    and private.is_https_url(links ->> 'github', 300)),
  contact_email text check (contact_email is null
    or (char_length(contact_email) <= 254 and contact_email ~ '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$')),
  city text references public.cities (slug) on update cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  owner_id uuid not null references public.profiles (id),   -- transfer RPCs only (FR-PAGE-4)
  verified boolean not null default false,                   -- set_verified only (FR-VER-1)
  reconfirm_verification boolean not null default false,     -- FR-VER-4 queue
  created_by uuid references public.profiles (id) on delete set null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.pages enable row level security;
create index pages_owner_idx on public.pages (owner_id);
create index pages_status_idx on public.pages (status, created_at);
create index pages_created_by_idx on public.pages (created_by, created_at desc);
create index pages_institution_idx on public.pages (institution_id);

create table public.page_review (
  page_id uuid primary key references public.pages (id) on delete cascade,
  rejection_reason text check (char_length(rejection_reason) <= 1000),
  previous_snapshot jsonb,
  updated_at timestamptz not null default now()
);
alter table public.page_review enable row level security;

-- T2. No direct writes ever: owner-checking RPCs arrive with FR-PAGE-7.
create table public.page_members (
  page_id uuid not null references public.pages (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'admin')),
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (page_id, user_id)
);
alter table public.page_members enable row level security;
create index page_members_user_idx on public.page_members (user_id);

-- T2. Follow lists are private to the follower; counts are public through page_follower_counts().
create table public.page_follows (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  page_id uuid not null references public.pages (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, page_id)
);
alter table public.page_follows enable row level security;
create index page_follows_page_idx on public.page_follows (page_id);

-- ------------------------------------------------------------------------------------------------
-- Helpers used by policies (SECURITY DEFINER so policies don't recurse or need column grants)
-- ------------------------------------------------------------------------------------------------
create function private.is_page_owner(p_page_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.pages where id = p_page_id and owner_id = (select auth.uid()));
$$;

create function private.is_page_member(p_page_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.page_members where page_id = p_page_id and user_id = (select auth.uid()));
$$;

-- ------------------------------------------------------------------------------------------------
-- Triggers
-- ------------------------------------------------------------------------------------------------
create function private.pages_before_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  new.created_at := now();
  new.updated_at := now();
  if v_uid is null then
    return new;            -- migrations, seed and CI imports run without a JWT
  end if;
  new.owner_id := v_uid;
  new.created_by := v_uid;
  new.verified := false;
  new.reconfirm_verification := false;
  if private.is_admin() then
    -- FR-PAGE-6: admins create organiser pages directly, owned by themselves until handed over.
    new.status := 'approved';
    new.approved_by := v_uid;
    new.approved_at := now();
    return new;
  end if;
  new.status := 'pending';
  new.institution_id := null;
  new.approved_by := null;
  new.approved_at := null;
  if private.is_reserved_handle(new.handle) then
    raise exception 'reserved_handle' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pages:' || v_uid::text, 0));
  if (select count(*) from public.pages
      where created_by = v_uid and created_at > now() - interval '7 days') >= 2 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger pages_before_insert before insert on public.pages
  for each row execute function private.pages_before_insert();

create function private.pages_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  new.id := old.id;
  new.created_at := old.created_at;
  new.created_by := old.created_by;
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
create trigger pages_before_update before update on public.pages
  for each row execute function private.pages_before_update();

create function private.pages_after_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_diff jsonb := private.diff(to_jsonb(old), to_jsonb(new), array['updated_at']);
  v_old_path text := '/p/' || old.handle;
  v_new_path text := '/p/' || new.handle;
  v_action text;
begin
  if v_diff -> 'after' = '{}'::jsonb then
    return null;
  end if;
  -- FR-SEO-7: a handle change of a page that has been public 301s from the old URL.
  if new.handle is distinct from old.handle and old.approved_at is not null then
    delete from public.slug_redirects where old_path = v_new_path;
    update public.slug_redirects set new_path = v_new_path where new_path = v_old_path;
    insert into public.slug_redirects (old_path, new_path) values (v_old_path, v_new_path)
    on conflict (old_path) do update set new_path = excluded.new_path;
  end if;
  v_action := case
    when new.status is distinct from old.status then
      case
        when new.status = 'approved' then 'page.approved'
        when new.status = 'rejected' then 'page.rejected'
        when old.status = 'rejected' then 'page.resubmitted'
        when private.is_admin() then 'page.unpublished'
        else 'page.rereview'
      end
    when new.owner_id is distinct from old.owner_id then 'page.owner_changed'
    when new.verified is distinct from old.verified then
      case when new.verified then 'page.verified' else 'page.unverified' end
    when new.institution_id is distinct from old.institution_id then 'page.institution_linked'
    when auth.uid() is not null and not private.is_admin() and old.status = 'approved' then 'page.edited_unreviewed'
    else 'page.edited'
  end;
  perform private.audit(v_action, 'pages', new.id::text, v_diff -> 'before', v_diff -> 'after');
  return null;
end;
$$;
create trigger pages_after_update after update on public.pages
  for each row execute function private.pages_after_update();

create function private.pages_after_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.audit('page.created', 'pages', new.id::text, null,
    jsonb_build_object('handle', new.handle, 'name', new.name, 'status', new.status));
  return null;
end;
$$;
create trigger pages_after_insert after insert on public.pages
  for each row execute function private.pages_after_insert();

-- ------------------------------------------------------------------------------------------------
-- RLS and grants
-- ------------------------------------------------------------------------------------------------
create policy pages_read on public.pages for select to anon, authenticated
  using (status = 'approved' or owner_id = (select auth.uid()) or private.is_admin());
create policy pages_insert on public.pages for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy pages_update on public.pages for update to authenticated
  using (owner_id = (select auth.uid()) or private.is_admin())
  with check (owner_id = (select auth.uid()) or private.is_admin());

create policy page_review_read on public.page_review for select to authenticated
  using (private.is_page_owner(page_id) or private.is_admin());

create policy page_members_read on public.page_members for select to authenticated
  using (private.is_page_member(page_id) or private.is_admin());

create policy page_follows_read_own on public.page_follows for select to authenticated
  using (user_id = (select auth.uid()));
create policy page_follows_insert_own on public.page_follows for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.pages p where p.id = page_id and p.status = 'approved'));
create policy page_follows_delete_own on public.page_follows for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.pages, public.page_review, public.page_members, public.page_follows from anon, authenticated;
-- Who owns or created a page is not public (DR-12): owner_id, created_by and approved_by are not
-- readable through the API. Owners find their pages with my_pages(); admins with admin_list_pages().
grant select (id, handle, name, type, description, logo_path, banner_path, institution_id, links,
              contact_email, city, status, verified, approved_at, created_at, updated_at)
  on public.pages to anon, authenticated;
grant insert (handle, name, type, description, logo_path, banner_path, links, contact_email, city)
  on public.pages to authenticated;
grant update (handle, name, type, description, logo_path, banner_path, links, contact_email, city)
  on public.pages to authenticated;
grant select on public.page_review to authenticated;
grant select on public.page_members to authenticated;
grant select, delete on public.page_follows to authenticated;
grant insert (page_id) on public.page_follows to authenticated;

revoke execute on all functions in schema private, public from public;
grant execute on function private.is_page_owner(uuid) to anon, authenticated;
grant execute on function private.is_page_member(uuid) to anon, authenticated;
