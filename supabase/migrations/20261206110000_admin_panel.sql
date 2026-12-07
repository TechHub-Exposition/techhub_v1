-- FR-ADM-1: /admin needs a server-side "is this caller an admin" check for the route gate (UX
-- only - every actual admin operation is still authorized in the database via private.is_admin()).
-- user_roles itself has no grants or policies at all (not even for admins), so the only way to
-- answer this from the client is a function that returns just the boolean.
create function public.is_current_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.is_admin();
$$;

-- FR-ADM-2, FR-ADM-6: the approval queue in one query - the event, who submitted it, its host
-- page/institution names, the "note to admins" (event_review.submitter_note), whether this is a
-- resubmission after an approved edit (event_review.previous_snapshot is set only by that re-
-- review path - see events_before_update in supabase/migrations/20261201050000_events.sql), and
-- whether another pending/approved event on the same day has a similar title (same join
-- possible_duplicates(uuid) uses, inlined here to flag every row in one query instead of N).
create function public.admin_list_events(p_status text default 'pending')
returns table (
  event public.events,
  submitter_handle text,
  host_page_name text,
  host_institution_name text,
  submitter_note text,
  is_resubmission boolean,
  possible_duplicate boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select e, pr.handle, hp.name, hi.name, er.submitter_note, er.previous_snapshot is not null,
    exists (
      select 1 from public.events o
      where o.id <> e.id
        and (o.starts_at at time zone 'Asia/Colombo')::date = (e.starts_at at time zone 'Asia/Colombo')::date
        and o.status in ('pending', 'approved')
        and extensions.similarity(o.title, e.title) > 0.5)
  from public.events e
  left join public.profiles pr on pr.id = e.submitted_by
  left join public.pages hp on hp.id = e.host_page_id
  left join public.institutions hi on hi.id = e.host_institution_id
  left join public.event_review er on er.event_id = e.id
  where p_status is null or e.status = p_status
  order by e.created_at;
end;
$$;

revoke execute on all functions in schema private, public from public;
grant execute on function public.is_current_admin() to authenticated;
grant execute on function public.admin_list_events(text) to authenticated;
