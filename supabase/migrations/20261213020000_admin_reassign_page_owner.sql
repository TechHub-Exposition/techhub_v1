-- FR-PAGE-12: Techhub admins reassign a page's owner when a committee leaves without handing over.
-- admin_transfer('page', ...) always replaces the page's oldest owner; with several owners an admin
-- has to name the one who left. This RPC takes that owner explicitly and otherwise follows the
-- assisted transfer (FR-SUB-12): admin only, written reason, ownership_transfers row the previous
-- owner can read, audit_log entries with the reason, verification cleared (FR-VER-4).
-- The new owner is added before the old one is removed, so the page is never left without an owner.

create function public.admin_reassign_page_owner(
  p_page_id uuid, p_from_user uuid, p_to_user uuid, p_reason text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_admin();
  v_reason text := private.require_reason(p_reason);
  v_label text;
  v_id uuid;
begin
  select name into v_label from public.pages where id = p_page_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.page_members where page_id = p_page_id for update;

  if not exists (select 1 from public.page_members
                 where page_id = p_page_id and user_id = p_from_user and role = 'owner') then
    raise exception 'not_owner' using errcode = '22023', detail = 'from_user is not an owner of this page';
  end if;
  if not exists (select 1 from public.profiles where id = p_to_user and deleted_at is null) then
    raise exception 'not_found' using errcode = 'P0002', detail = 'recipient';
  end if;
  if exists (select 1 from public.page_members
             where page_id = p_page_id and user_id = p_to_user and role = 'owner') then
    -- Covers p_to_user = p_from_user too. Removing a stale co-owner is remove_page_member.
    raise exception 'invalid_recipient' using errcode = '22023', detail = 'already an owner';
  end if;

  update public.ownership_transfers set status = 'cancelled', resolved_at = now()
  where target_type = 'page' and target_id = p_page_id and status = 'open';
  insert into public.ownership_transfers (target_type, target_id, target_label, from_user, to_user,
    started_by, status, assisted, reason, resolved_at)
  values ('page', p_page_id, left(v_label, 200), p_from_user, p_to_user, v_admin, 'accepted', true,
    v_reason, now())
  returning id into v_id;

  perform private.set_audit_reason(v_reason);
  -- Upserts p_to_user as owner (promoting a page admin), then removes p_from_user and moves the
  -- page's events they submitted; writes page.owner_changed.
  perform private.apply_transfer('page', p_page_id, p_from_user, p_to_user);
  perform private.audit('transfer.assisted', 'ownership_transfers', v_id::text, null,
    jsonb_build_object('target_type', 'page', 'target_id', p_page_id, 'from', p_from_user, 'to', p_to_user));
  perform private.set_audit_reason(null);
  return v_id;
end;
$$;

revoke execute on function public.admin_reassign_page_owner(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.admin_reassign_page_owner(uuid, uuid, uuid, text) to authenticated;
