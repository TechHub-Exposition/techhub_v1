-- FR-CMT-3, FR-CMT-9 (#42): a public wrapper so the comment UI (a client component, since cached
-- public pages never read cookies - AGENTS.md rule 7) can ask "can I hide comments on this event?"
-- without duplicating private.can_edit_event()'s owner-or-admin logic. Read-only, so a direct
-- wrapper is enough; the actual hide/unhide is still enforced independently inside those RPCs.
create function public.can_moderate_event_comments(p_event_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.can_edit_event(p_event_id);
$$;

revoke execute on function public.can_moderate_event_comments(uuid) from public;
grant execute on function public.can_moderate_event_comments(uuid) to authenticated;
