-- FR-DISC-4: free-text search covers title, summary, description, tags and host page name.
-- 20261201050000_events.sql indexed only title, summary and tags.
--
-- Description: added to the stored search vector at weight D, so it ranks below the other fields.
-- PG 17 can change a generated column's expression in place; events_search_idx is rebuilt with it.
--
-- Host page name: matched in search_events through public.pages, not copied onto events. A copy
-- would need a trigger on pages that updates events, and an UPDATE on events runs the re-review
-- triggers (FR-SUB-8) on every event of a renamed page. Only approved pages match, so a pending
-- page's name, which its owner can read under RLS, never changes public search results.

alter table public.events alter column search set expression as (
  setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A')
  || setweight(to_tsvector('english'::regconfig, coalesce(summary, '')), 'B')
  || setweight(array_to_tsvector(tags), 'C')
  || setweight(to_tsvector('english'::regconfig, coalesce(description_md, '')), 'D'));

create index pages_name_search_idx on public.pages
  using gin (to_tsvector('english'::regconfig, name));

-- Same signature as before, so the grants from 20261201100000_public_rpcs.sql carry over.
create or replace function public.search_events(
  p_q text default null,
  p_type text default null,
  p_subtype text default null,
  p_topic text default null,
  p_city text default null,
  p_institution uuid default null,
  p_host_page uuid default null,
  p_mode text default null,
  p_free boolean default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_after_starts_at timestamptz default null,
  p_after_id uuid default null,
  p_limit integer default 20)
returns setof public.events
language sql stable security invoker set search_path = ''
as $$
  with q as (
    select nullif(btrim(left(p_q, 200)), '') as text
  ), tsq as (
    select websearch_to_tsquery('english'::regconfig, q.text) as query from q where q.text is not null
  )
  select e.*
  from public.events e, q
  where e.status = 'approved'
    and (q.text is null
         or e.search @@ (select query from tsq)
         or e.title ilike '%' || replace(replace(replace(q.text, '\', '\\'), '%', '\%'), '_', '\_') || '%'
         or e.host_page_id in (
           select p.id from public.pages p
           where p.status = 'approved'
             and to_tsvector('english'::regconfig, p.name) @@ (select query from tsq)))
    and (p_type is null or e.type = p_type)
    and (p_subtype is null or e.subtype = p_subtype)
    and (p_topic is null or e.topics @> array[p_topic])
    and (p_city is null or e.city = p_city)
    and (p_institution is null or e.host_institution_id = p_institution)
    and (p_host_page is null or e.host_page_id = p_host_page)
    and (p_mode is null or e.mode = p_mode)
    and (p_free is null or (coalesce(e.price_lkr, 0) = 0) = p_free)
    and e.ends_at >= coalesce(p_from, now())
    and (p_to is null or e.starts_at < p_to)
    and (p_after_starts_at is null or (e.starts_at, e.id) > (p_after_starts_at, p_after_id))
  order by e.starts_at, e.id
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;
