-- FR-PAGE-6, OI-8: an event an admin posts without a host page ("Just me", admin-only since
-- 20261213030000_organiser_accounts.sql) is Techhub's own listing, so it shows "Added by Techhub"
-- like events on a seeded page (pages.added_by_techhub).
--
-- events.added_by_techhub is derived, never written by a client: a trigger sets it on every insert
-- and update from host_page_id and the submitter's admin role. Moving the event to a page, or
-- transferring it to a non-admin (private.apply_transfer), clears it.
--
-- Public read (table-level select on events already covers new columns); no API role gets an
-- insert or update grant on it.

alter table public.events add column added_by_techhub boolean not null default false;

create or replace function private.events_set_added_by_techhub()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.added_by_techhub := new.host_page_id is null
    and new.submitted_by is not null
    and exists (select 1 from public.user_roles r where r.user_id = new.submitted_by and r.role = 'admin');
  return new;
end;
$$;

-- "d" so it runs after events_b_* (which fix submitted_by on insert) and events_c_*.
create trigger events_d_added_by_techhub before insert or update on public.events
  for each row execute function private.events_set_added_by_techhub();

revoke execute on function private.events_set_added_by_techhub() from public, anon, authenticated;

-- Backfill: page-less events already posted by admins.
update public.events e set added_by_techhub = true
where e.host_page_id is null
  and exists (select 1 from public.user_roles r where r.user_id = e.submitted_by and r.role = 'admin');
