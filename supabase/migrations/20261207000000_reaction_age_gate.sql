-- Review feedback on #88: on 2026-12-05 the lead set the minimum age at 16+ and decided reactions
-- (and later comments) must enforce `profiles.age_confirmed_at is not null` in the DB, not just in
-- the UI, since a user who skipped onboarding could otherwise react via REST directly.
create or replace function private.reactions_before()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.user_id := auth.uid();
    end if;
    new.created_at := now();
  else
    new.user_id := old.user_id;
    new.event_id := old.event_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  if not exists (select 1 from public.profiles where id = new.user_id and age_confirmed_at is not null) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- FR-RX-5: approved events that haven't ended.
  if not exists (select 1 from public.events
                 where id = new.event_id and status = 'approved' and ends_at > now()) then
    raise exception 'event_not_open' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
