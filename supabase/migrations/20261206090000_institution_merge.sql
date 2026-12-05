-- FR-ADM-10: admins merge two institutions. add/edit already work through institutions' own RLS
-- (institutions_admin_insert/update); accept/decline already exist as resolve_institution_request().
-- Merge is the remaining piece: move every reference from the "from" institution to the "to" one,
-- then delete "from". There is no public institution page/slug route yet (unlike merge_page's
-- /p/<handle>), so there is no redirect to write.

create function public.merge_institution(p_from uuid, p_to uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_from public.institutions;
  v_to public.institutions;
begin
  select * into v_from from public.institutions where id = p_from for update;
  select * into v_to from public.institutions where id = p_to for update;
  if v_from.id is null or v_to.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_from.id = v_to.id then
    raise exception 'same_institution' using errcode = '22023';
  end if;
  perform private.set_audit_reason('merge into ' || v_to.slug);
  update public.events set host_institution_id = v_to.id where host_institution_id = v_from.id;
  update public.pages set institution_id = v_to.id where institution_id = v_from.id;
  update public.profile_private set institution_id = v_to.id where institution_id = v_from.id;
  update public.institution_requests set institution_id = v_to.id where institution_id = v_from.id;
  delete from public.institutions where id = v_from.id;
  perform private.audit('institution.merged', 'institutions', v_from.id::text, to_jsonb(v_from),
    jsonb_build_object('into', v_to.id));
  perform private.set_audit_reason(null);
end;
$$;

revoke execute on all functions in schema private, public from public;
grant execute on function public.merge_institution(uuid, uuid) to authenticated;
