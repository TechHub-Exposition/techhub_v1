-- Privacy fixes found while building /me/submissions and /u/[handle] (PR 69, issue #33).
--
-- 1. admin_note is an internal admin note. Before this migration the table-level SELECT grant let
--    the submitter and host-page owners read it over REST. Authenticated users now get a column
--    grant without it. Nothing in the app reads it yet; the admin queue (#35) will need an
--    admin-only RPC to show it.
-- 2. FR-AUTH-7: a rejection reason is shown "to its submitter and to no one else". event_review
--    rows were readable by anyone who can edit the event (can_edit_event), which includes the
--    owner of the host page. Reading is now limited to the submitter and admins. Updating (the
--    note to admins) still follows can_edit_event.
-- 3. FR-PRO-1: hosted_count counts approved events that are not cancelled or removed, which
--    matches the events listed on the profile.

-- 1 -----------------------------------------------------------------------------------------------
revoke select on public.event_review from authenticated;
grant select (event_id, submitter_note, rejection_reason, unpublish_reason, previous_snapshot, updated_at)
  on public.event_review to authenticated;

-- 2 -----------------------------------------------------------------------------------------------
create function private.is_event_submitter(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.events e
                 where e.id = p_event_id and e.submitted_by = (select auth.uid()));
$$;

drop policy event_review_read on public.event_review;
create policy event_review_read on public.event_review for select to authenticated
  using ((select auth.uid()) is not null and (private.is_event_submitter(event_id) or private.is_admin()));

-- 3 -----------------------------------------------------------------------------------------------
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
  return v_out;
end;
$$;

revoke execute on all functions in schema private, public from public;
grant execute on function private.is_event_submitter(uuid) to authenticated;
