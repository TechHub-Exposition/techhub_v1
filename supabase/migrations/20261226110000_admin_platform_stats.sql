-- FR-ADM-15: platform totals for Admin > Analytics.
--
-- One read-only RPC, admins only. SECURITY DEFINER because reactions, follows, memberships and
-- sessions are private per user, even to admins: this returns totals and never a row or an id.
--
-- Accounts are split by profiles.role, which people pick themselves and which grants nothing.
-- 'approved_organisers' is the real permission, from public.user_roles.
create function public.admin_platform_stats()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_since constant timestamptz := now() - interval '30 days';
begin
  perform private.require_admin();
  return jsonb_build_object(
    -- The six groups from 'student' to 'setup_unfinished' add up to 'total'.
    'accounts', (
      select jsonb_build_object(
        'total', count(*),
        'new_30d', count(*) filter (where p.created_at >= v_since),
        'student', count(*) filter (where p.role = 'student'),
        'organiser', count(*) filter (where p.role = 'organiser'),
        'professional', count(*) filter (where p.role = 'professional'),
        'other', count(*) filter (where p.role = 'other'),
        'undisclosed', count(*) filter (where p.role is null and p.onboarded_at is not null),
        'setup_unfinished', count(*) filter (where p.role is null and p.onboarded_at is null),
        -- last_sign_in_at alone misses people who stay signed in; their session keeps refreshing.
        -- auth.sessions.refreshed_at is a UTC timestamp without time zone.
        'active_30d', count(*) filter (where
          exists (select 1 from auth.users u where u.id = p.id and u.last_sign_in_at >= v_since)
          or exists (select 1 from auth.sessions s
                     where s.user_id = p.id and s.refreshed_at >= v_since at time zone 'utc')))
      from public.profiles p
      where p.deleted_at is null),
    'roles', (
      select jsonb_build_object(
        'admins', count(*) filter (where r.role = 'admin'),
        'approved_organisers', count(*) filter (where r.role = 'organiser'))
      from public.user_roles r),
    'pages', (
      select jsonb_build_object(
        'total', count(*),
        'approved', count(*) filter (where g.status = 'approved'),
        'pending', count(*) filter (where g.status = 'pending'),
        'rejected', count(*) filter (where g.status = 'rejected'),
        'verified', count(*) filter (where g.verified),
        'university_club', count(*) filter (where g.type = 'university_club'),
        'company', count(*) filter (where g.type = 'company'),
        'community', count(*) filter (where g.type = 'community'),
        'event_series', count(*) filter (where g.type = 'event_series'))
      from public.pages g),
    -- People, not memberships: someone who owns three pages counts once.
    'page_team', (
      select jsonb_build_object(
        'owners', count(distinct m.user_id) filter (where m.role = 'owner'),
        'admins', count(distinct m.user_id) filter (where m.role = 'admin'))
      from public.page_members m),
    -- The six groups add up to 'total'. Unpublished for abuse = removed_at, with status 'pending'.
    'events', (
      select jsonb_build_object(
        'total', count(*),
        'upcoming', count(*) filter (where e.removed_at is null and e.status = 'approved'
                                       and e.cancelled_at is null and e.ends_at > now()),
        'held', count(*) filter (where e.removed_at is null and e.status = 'approved'
                                   and e.cancelled_at is null and e.ends_at <= now()),
        'cancelled', count(*) filter (where e.removed_at is null and e.status = 'approved'
                                        and e.cancelled_at is not null),
        'pending', count(*) filter (where e.removed_at is null and e.status = 'pending'),
        'rejected', count(*) filter (where e.removed_at is null and e.status = 'rejected'),
        'removed', count(*) filter (where e.removed_at is not null))
      from public.events e),
    'engagement', jsonb_build_object(
      'interested', (select count(*) from public.reactions r where r.kind = 'interested'),
      'going', (select count(*) from public.reactions r where r.kind = 'going'),
      'comments', (select count(*) from public.comments c where c.deleted_at is null and not c.hidden),
      'follows', (select count(*) from public.page_follows)));
end;
$$;

revoke execute on function public.admin_platform_stats() from public;
grant execute on function public.admin_platform_stats() to authenticated;
