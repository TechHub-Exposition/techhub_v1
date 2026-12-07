-- #96: field diff for re-submitted events (FR-ADM-2) and an admin-only note (DR-7).
--
-- 1. admin_list_events (20261206110000, merged - not edited) returns the previous approved
--    snapshot too, so the admin queue can diff against it. The event row itself already carries
--    every field (description, tags, price, capacity, links, type details); only the TS mapping
--    and the card were missing them.
-- 2. admin_note was already writable by an admin directly on event_review (its before-update
--    trigger already forbids a non-admin from touching it), but PR 70 (20261205090000) revoked
--    everyone's read grant on the column, including admins'. These two RPCs are the only way to
--    read or write it now; set_admin_note audits the change.

drop function public.admin_list_events(text);
create function public.admin_list_events(p_status text default 'pending')
returns table (
  event public.events,
  submitter_handle text,
  host_page_name text,
  host_institution_name text,
  submitter_note text,
  is_resubmission boolean,
  possible_duplicate boolean,
  previous_snapshot jsonb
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
        and extensions.similarity(o.title, e.title) > 0.5),
    er.previous_snapshot
  from public.events e
  left join public.profiles pr on pr.id = e.submitted_by
  left join public.pages hp on hp.id = e.host_page_id
  left join public.institutions hi on hi.id = e.host_institution_id
  left join public.event_review er on er.event_id = e.id
  where p_status is null or e.status = p_status
  order by e.created_at;
end;
$$;

create function public.get_admin_note(p_event_id uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_admin();
  return (select admin_note from public.event_review where event_id = p_event_id);
end;
$$;

create function public.set_admin_note(p_event_id uuid, p_note text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_before text;
  v_note text := nullif(btrim(p_note), '');
begin
  perform private.require_admin();
  if v_note is not null and char_length(v_note) > 2000 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  select admin_note into v_before from public.event_review where event_id = p_event_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.event_review set admin_note = v_note where event_id = p_event_id;
  perform private.audit('event.admin_note_set', 'event_review', p_event_id::text,
    jsonb_build_object('admin_note', v_before), jsonb_build_object('admin_note', v_note));
end;
$$;

revoke execute on all functions in schema private, public from public;
grant execute on function public.admin_list_events(text) to authenticated;
grant execute on function public.get_admin_note(uuid), public.set_admin_note(uuid, text) to authenticated;
