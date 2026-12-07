-- FR-DISC-5: include hybrid events for either participation mode before applying the page limit.
-- An explicit calendar window selects by start date, like the month landing pages. An unbounded
-- upcoming search continues to include events in progress. Keep the RPC signature and grants.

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
    and e.cancelled_at is null
    and e.removed_at is null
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
    and (p_mode is null or e.mode = p_mode
         or (e.mode = 'hybrid' and p_mode in ('online', 'in_person')))
    and (p_free is null or (coalesce(e.price_lkr, 0) = 0) = p_free)
    and e.ends_at >= coalesce(p_from, now())
    and (p_to is null or (e.starts_at >= coalesce(p_from, '-infinity') and e.starts_at < p_to))
    and (p_after_starts_at is null or (e.starts_at, e.id) > (p_after_starts_at, p_after_id))
  order by e.starts_at, e.id
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;
