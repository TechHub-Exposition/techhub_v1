-- FR-PRO-2, FR-PRO-3: the handle a user picks on the onboarding screen does not start the 30-day
-- handle-change limit, so a new user can still fix a typo in /me afterwards.
--
-- The exemption applies only to the single update that also completes onboarding (onboarded_at
-- goes from null to set). That happens once per account: onboarded_at can't be cleared (the
-- trigger only accepts setting it to now()). A user who never onboards gets no free changes: a
-- handle change without completing onboarding is limited as before. Reserved handles are
-- refused either way.

create or replace function private.profiles_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_onboarding boolean := old.onboarded_at is null and new.onboarded_at is not null;
begin
  new.id := old.id;
  new.created_at := old.created_at;
  if auth.uid() is not null and not private.is_admin() then
    if new.handle is distinct from old.handle then
      if private.is_reserved_handle(new.handle) then
        raise exception 'reserved_handle' using errcode = '22023';
      end if;
      if not v_onboarding then
        if old.handle_changed_at is not null and old.handle_changed_at > now() - interval '30 days' then
          raise exception 'rate_limited' using errcode = 'P0001', detail = 'handle can change once per 30 days';
        end if;
        new.handle_changed_at := now();
      else
        new.handle_changed_at := old.handle_changed_at;
      end if;
    end if;
    if new.display_name is distinct from old.display_name and private.is_reserved_display_name(new.display_name) then
      raise exception 'reserved_name' using errcode = '22023';
    end if;
    -- Timestamps the user can set but not backdate, and once set never clear.
    if new.onboarded_at is distinct from old.onboarded_at then
      new.onboarded_at := case when old.onboarded_at is null and new.onboarded_at is not null then now() else old.onboarded_at end;
    end if;
    if new.age_confirmed_at is distinct from old.age_confirmed_at and new.age_confirmed_at is not null then
      new.age_confirmed_at := now();
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
