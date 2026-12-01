-- Read RPCs for public pages and the logged-in home feed (SRS §7.3).

-- Feed and search (FR-DISC). SECURITY INVOKER: RLS applies, and only approved events are listed.
-- Defaults to upcoming events; pass p_from => '-infinity' for past ones. Keyset cursor on
-- (starts_at, id): pass the last row's values as p_after_starts_at / p_after_id.
create function public.search_events(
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
  )
  select e.*
  from public.events e, q
  where e.status = 'approved'
    and (q.text is null
         or e.search @@ websearch_to_tsquery('english'::regconfig, q.text)
         or e.title ilike '%' || replace(replace(replace(q.text, '\', '\\'), '%', '\%'), '_', '\_') || '%')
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

-- FR-PRO-1, -5, -6: public fields always; institution and upcoming Going events only when the
-- owner opted in (both off by default).
create function public.get_public_profile(p_handle text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_p public.profiles;
  v_pp public.profile_private;
  v_out jsonb;
begin
  select * into v_p from public.profiles where handle = lower(btrim(p_handle)) and deleted_at is null;
  if v_p.id is null then
    return null;
  end if;
  select * into v_pp from public.profile_private where user_id = v_p.id;
  v_out := jsonb_build_object(
    'id', v_p.id, 'handle', v_p.handle, 'display_name', v_p.display_name, 'avatar_url', v_p.avatar_url,
    'role', v_p.role, 'bio', v_p.bio, 'organisation', v_p.organisation, 'links', v_p.links,
    'verified', v_p.verified, 'joined_at', v_p.created_at,
    'hosted_count', (select count(*) from public.events where submitted_by = v_p.id and status = 'approved'),
    'recent_comments', coalesce((
      select jsonb_agg(c order by c.created_at desc) from (
        select cm.id, cm.body, cm.created_at, e.slug as event_slug, e.title as event_title
        from public.comments cm join public.events e on e.id = cm.event_id
        where cm.author_id = v_p.id and cm.deleted_at is null and not cm.hidden and e.status = 'approved'
        order by cm.created_at desc limit 20) as c), '[]'::jsonb));
  if coalesce(v_pp.show_institution, false) and v_pp.institution_id is not null then
    v_out := v_out || jsonb_build_object('institution', (
      select jsonb_build_object('id', i.id, 'slug', i.slug, 'name', i.name, 'short_name', i.short_name)
      from public.institutions i where i.id = v_pp.institution_id));
  end if;
  if coalesce(v_pp.show_going, false) then
    v_out := v_out || jsonb_build_object('going', coalesce((
      select jsonb_agg(g order by g.starts_at) from (
        select e.id, e.slug, e.title, e.starts_at, e.city, e.mode
        from public.reactions r join public.events e on e.id = r.event_id
        where r.user_id = v_p.id and r.kind = 'going' and e.status = 'approved' and e.ends_at > now()
        order by e.starts_at limit 20) as g), '[]'::jsonb));
  end if;
  return v_out;
end;
$$;

-- FR-INST-5: up to 3 upcoming events at the caller's institution and the unseen count.
create function public.institution_feed()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_pp public.profile_private;
begin
  select * into v_pp from public.profile_private where user_id = auth.uid();
  if v_pp.institution_id is null then
    return jsonb_build_object('events', '[]'::jsonb, 'unseen_count', 0);
  end if;
  return jsonb_build_object(
    'events', coalesce((
      select jsonb_agg(x order by x.starts_at) from (
        select e.id, e.slug, e.title, e.summary, e.starts_at, e.ends_at, e.city, e.mode, e.cover_path
        from public.events e
        where e.host_institution_id = v_pp.institution_id and e.status = 'approved' and e.ends_at > now()
        order by e.starts_at limit 3) as x), '[]'::jsonb),
    'unseen_count', (
      select count(*) from public.events e
      where e.host_institution_id = v_pp.institution_id and e.status = 'approved' and e.ends_at > now()
        and e.approved_at > coalesce(v_pp.institution_seen_at, '-infinity'::timestamptz)));
end;
$$;

create function public.mark_institution_seen()
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.profile_private set institution_seen_at = now() where user_id = (select auth.uid());
$$;

-- FR-ADM-10: accept (optionally creating the institution) or decline a request.
create function public.resolve_institution_request(p_request_id uuid, p_action text, p_institution_id uuid default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_req public.institution_requests;
  v_inst uuid := p_institution_id;
  v_slug text;
  v_i integer := 1;
begin
  select * into v_req from public.institution_requests where id = p_request_id for update;
  if v_req.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_req.status <> 'open' then
    raise exception 'not_open' using errcode = 'P0001';
  end if;
  if p_action = 'decline' then
    update public.institution_requests set status = 'declined', resolved_at = now(), resolved_by = v_admin
    where id = p_request_id;
    perform private.audit('institution_request.declined', 'institution_requests', p_request_id::text);
    return null;
  elsif p_action <> 'accept' then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  if v_inst is null then
    v_slug := coalesce(nullif(private.slugify(v_req.name, 70), ''), 'institution');
    while exists (select 1 from public.institutions where slug = v_slug) loop
      v_i := v_i + 1;
      v_slug := coalesce(nullif(private.slugify(v_req.name, 70), ''), 'institution') || '-' || v_i::text;
    end loop;
    insert into public.institutions (slug, name, kind) values (v_slug, btrim(v_req.name), 'other')
    returning id into v_inst;
  end if;
  update public.institution_requests set status = 'accepted', institution_id = v_inst,
    resolved_at = now(), resolved_by = v_admin
  where id = p_request_id;
  insert into public.profile_private (user_id, institution_id) values (v_req.user_id, v_inst)
  on conflict (user_id) do update set institution_id = excluded.institution_id;
  perform private.audit('institution_request.accepted', 'institution_requests', p_request_id::text,
    null, jsonb_build_object('institution_id', v_inst, 'user_id', v_req.user_id));
  return v_inst;
end;
$$;

-- FR-SEO-10: what /e/[slug] should answer without exposing non-approved events: 'ok', 'gone'
-- (unpublished for abuse, 410) or 'not_found' (404, including events pending re-review).
create function public.event_route_status(p_slug text)
returns text
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case when status = 'approved' then 'ok' when removed_at is not null then 'gone' else 'not_found' end
    from public.events where slug = p_slug), 'not_found');
$$;

create function public.page_follower_counts(p_page_ids uuid[])
returns table (page_id uuid, followers bigint)
language sql stable security definer set search_path = ''
as $$
  select p.id, count(f.user_id)
  from public.pages p left join public.page_follows f on f.page_id = p.id
  where p.id = any (p_page_ids[1:100]) and p.status = 'approved'
  group by p.id;
$$;

revoke execute on all functions in schema private, public from public;
grant execute on function
  public.search_events(text, text, text, text, text, uuid, uuid, text, boolean, timestamptz, timestamptz, timestamptz, uuid, integer),
  public.get_public_profile(text),
  public.event_route_status(text),
  public.page_follower_counts(uuid[])
to anon, authenticated;
grant execute on function
  public.institution_feed(),
  public.mark_institution_seen(),
  public.resolve_institution_request(uuid, text, uuid)
to authenticated;
