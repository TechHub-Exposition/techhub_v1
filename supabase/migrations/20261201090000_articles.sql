-- Articles (T3, DR-14, FR-ART-1..3), minimal: table, RLS, author role, review status and the
-- body RPC. Anon can't read body_md; logged-in users get it from get_article_body().

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 140),
  title text not null check (char_length(btrim(title)) between 5 and 160),
  excerpt text check (char_length(excerpt) <= 1000),
  body_md text not null check (char_length(body_md) between 1 and 50000),
  cover_path text check (private.is_storage_path(cover_path)),
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.articles enable row level security;
create index articles_published_idx on public.articles (status, published_at desc);
create index articles_author_idx on public.articles (author_id);

create function private.articles_before()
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
    new.author_id := old.author_id;
    new.created_at := old.created_at;
    if old.published_at is not null then
      new.slug := old.slug;
    end if;
    if v_uid is not null and not v_admin and old.status in ('approved', 'rejected') then
      new.status := 'pending';     -- same review flow as events (FR-ART-2)
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger articles_before before insert or update on public.articles
  for each row execute function private.articles_before();

create policy articles_read on public.articles for select to anon, authenticated
  using (status = 'approved' or author_id = (select auth.uid()) or private.is_admin());
create policy articles_insert on public.articles for insert to authenticated
  with check (author_id = (select auth.uid()) and (private.has_role('author') or private.is_admin()));
create policy articles_update on public.articles for update to authenticated
  using (author_id = (select auth.uid()) or private.is_admin())
  with check (author_id = (select auth.uid()) or private.is_admin());

revoke all on public.articles from anon, authenticated;
grant select (id, slug, title, excerpt, cover_path, author_id, status, published_at, created_at, updated_at)
  on public.articles to anon;
grant select on public.articles to authenticated;
grant insert (slug, title, excerpt, body_md, cover_path), update (slug, title, excerpt, body_md, cover_path)
  on public.articles to authenticated;

create function public.get_article_body(p_slug text)
returns text
language sql stable security definer set search_path = ''
as $$
  select body_md from public.articles
  where slug = p_slug and (status = 'approved' or author_id = (select auth.uid()) or private.is_admin());
$$;

create function public.review_article(p_article_id uuid, p_approve boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  update public.articles
  set status = case when p_approve then 'approved' else 'rejected' end,
      published_at = case when p_approve then coalesce(published_at, now()) else published_at end
  where id = p_article_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.audit(case when p_approve then 'article.approved' else 'article.rejected' end,
    'articles', p_article_id::text);
end;
$$;

revoke execute on all functions in schema private, public from public;
grant execute on function private.has_role(text) to authenticated;
grant execute on function public.get_article_body(text) to authenticated;
grant execute on function public.review_article(uuid, boolean) to authenticated;
