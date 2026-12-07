-- Minimum age (16+, OI-13, decided 2026-12-05) for comments, as 20261207000000 did for reactions:
-- a user who skipped onboarding must not be able to comment through REST either. A separate
-- trigger rather than another copy of comments_before_insert(); it fires first (triggers run in
-- name order), so an unconfirmed user gets 'forbidden' before rate limits or the event checks.
create function private.comments_age_gate()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and age_confirmed_at is not null) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger comments_age_gate before insert on public.comments
  for each row execute function private.comments_age_gate();

revoke execute on function private.comments_age_gate() from public;
