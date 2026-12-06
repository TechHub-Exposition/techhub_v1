-- FR-ADM-11: let an admin revert an unreviewed edit back to what it was before. audit_log.before
-- is already a diff (private.diff(), changed keys only - see events_after_update), so
-- jsonb_populate_record() against the current row fills in only the columns that changed and
-- leaves every other column (including status, slug, submitted_by, ...) untouched.
--
-- FR-ADM-8 (viewing the log) and FR-ADM-12 (get_submitter_contact) needed no new RPC:
-- audit_log already has an admin-only read policy and public.get_submitter_contact() already
-- exists (20261201070000_admin_and_transfers.sql) - this migration only adds what was missing.
-- FR-ADM-13 (cities/subtypes/topics/landing_copy) needed no RPC either: admins already write
-- those tables directly, under RLS (20261201020000_lookups.sql).
create function public.revert_event_edit(p_audit_id bigint)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_target_id text;
  v_action text;
  v_before jsonb;
begin
  select target_id, action, before into v_target_id, v_action, v_before
  from public.audit_log
  where id = p_audit_id and target_table = 'events';
  if v_target_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Only edits of the events row itself. Section edits (event.section_edited_unreviewed) are also
  -- logged against target_table 'events', but their before/after is {"<section table>": row}, so
  -- jsonb_populate_record() below would change nothing and still log a revert. Auto-published
  -- events have no "before" at all. Both are refused rather than silently "reverted".
  if v_action not in ('event.edited_unreviewed', 'event.edited')
     or v_before is null
     or not (v_before ?| array['subtype', 'topics', 'title', 'summary', 'description_md', 'starts_at',
       'ends_at', 'mode', 'venue_name', 'address', 'city', 'online_url', 'registration_mode',
       'registration_url', 'price_lkr', 'capacity', 'tags', 'details', 'cover_path', 'host_page_id',
       'host_page_suggestion', 'host_institution_id', 'photo_album_url']) then
    raise exception 'nothing_to_revert' using errcode = '22023';
  end if;

  update public.events e set
    (subtype, topics, title, summary, description_md, starts_at, ends_at, mode, venue_name, address,
     city, online_url, registration_mode, registration_url, price_lkr, capacity, tags, details,
     cover_path, host_page_id, host_page_suggestion, host_institution_id, photo_album_url)
    = (select subtype, topics, title, summary, description_md, starts_at, ends_at, mode, venue_name,
              address, city, online_url, registration_mode, registration_url, price_lkr, capacity,
              tags, details, cover_path, host_page_id, host_page_suggestion, host_institution_id,
              photo_album_url
       from jsonb_populate_record(e, v_before))
  where e.id = v_target_id::uuid;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.audit('event.reverted', 'events', v_target_id, v_before);
end;
$$;

revoke execute on all functions in schema private, public from public;
grant execute on function public.revert_event_edit(bigint) to authenticated;
