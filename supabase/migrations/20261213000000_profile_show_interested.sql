-- Profile: let a person show the events they're Interested in, opt-in like show_going.
-- Default off; only the owner can change it (existing profile_private RLS: own row only).

alter table public.profile_private add column show_interested boolean not null default false;

grant insert (show_interested) on public.profile_private to authenticated;
grant update (show_interested) on public.profile_private to authenticated;

-- Latest definition is 20261205090000_event_review_privacy.sql; unchanged except the block above `return`.
create or replace function public.get_public_profile(p_handle text)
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
    'hosted_count', (select count(*) from public.events where submitted_by = v_p.id and status = 'approved'
                      and cancelled_at is null and removed_at is null),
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
  -- Opt-in like Going (FR-RX: a person's reactions are private unless they choose to show them).
  if coalesce(v_pp.show_interested, false) then
    v_out := v_out || jsonb_build_object('interested', coalesce((
      select jsonb_agg(g order by g.starts_at) from (
        select e.id, e.slug, e.title, e.starts_at, e.city, e.mode
        from public.reactions r join public.events e on e.id = r.event_id
        where r.user_id = v_p.id and r.kind = 'interested' and e.status = 'approved'
          and e.cancelled_at is null and e.removed_at is null and e.ends_at > now()
        order by e.starts_at limit 20) as g), '[]'::jsonb));
  end if;
  return v_out;
end;
$$;
