-- FR-PAGE-6, OI-8: seeded events are shown as "Added by Techhub" until their page is handed over.
-- The seed importer (scripts/seed-import.ts) creates each organiser's page owned by the Techhub
-- account and sets added_by_techhub. Any change of page owner (admin reassign, assisted transfer,
-- or an accepted two-step transfer) runs private.apply_transfer, which clears the flag, so the
-- label drops the moment the organiser takes the page over.
--
-- Public read (the badge shows to visitors); no API role can write it. Only the importer (direct
-- DB connection, CI) or SQL by the lead sets it.

alter table public.pages add column added_by_techhub boolean not null default false;

grant select (added_by_techhub) on public.pages to anon, authenticated;

-- Same body as 20261211000000_page_members_roles.sql, plus clearing added_by_techhub.
create or replace function private.apply_transfer(p_target_type text, p_target_id uuid, p_from uuid, p_to uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_verified boolean;
begin
  if p_target_type = 'event' then
    update public.events set submitted_by = p_to where id = p_target_id;
  else
    insert into public.page_members (page_id, user_id, role, added_by)
    values (p_target_id, p_to, 'owner', coalesce(auth.uid(), p_to))
    on conflict (page_id, user_id) do update set role = 'owner';

    if p_from is not null and p_from <> p_to then
      delete from public.page_members where page_id = p_target_id and user_id = p_from;
      update public.events set submitted_by = p_to where host_page_id = p_target_id and submitted_by = p_from;
    end if;

    select verified into v_verified from public.pages where id = p_target_id;
    if v_verified then
      update public.pages set verified = false, reconfirm_verification = true where id = p_target_id;
    end if;
    update public.pages set added_by_techhub = false where id = p_target_id and added_by_techhub;
    perform private.audit('page.owner_changed', 'pages', p_target_id::text,
      jsonb_build_object('from', p_from), jsonb_build_object('to', p_to));
  end if;
end;
$$;
