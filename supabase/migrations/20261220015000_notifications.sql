-- In-app notifications (phase 2, SRS §3.22, tracking issue #199): the notification centre's data
-- layer. FR-NOTIF-1, -8, DR-32. Everything else in the tracking issue (#201-#206) builds on this.
--
-- Written only by SECURITY DEFINER code (private.notify, or a bespoke insert in a later trigger):
-- the app never inserts a row directly, so a row is always something the backend decided happened,
-- never something the client claims happened to it.
--
-- No Realtime, no Worker fan-out, no rendered text: the bell and /me/notifications ask Supabase
-- directly from the browser for notification_unread_count()/the rows, and turn kind + params into
-- a sentence from src/lib/messages/en.ts (#204, #205). That keeps rows small and lets copy change
-- without a data migration.

create extension if not exists pg_cron with schema pg_catalog;

-- ------------------------------------------------------------------------------------------------
-- Table. The kind list below is everything already specified across #201 (admin decisions, page
-- roles, ownership transfers), #202 (canceled/rescheduled), #203 (the "tomorrow" reminder) and #206
-- (comment replies) - all filed under the same tracking issue - so it is written once instead of
-- across five ALTER TABLE migrations. Extend `notifications_kind_check` if a later kind shows up
-- that isn't on this list yet.
-- ------------------------------------------------------------------------------------------------
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null constraint notifications_kind_check check (kind in (
    'page.approved', 'page.rejected', 'page.unpublished', 'page.verified', 'page.unverified',
    'event.approved', 'event.rejected', 'event.unpublished',
    'organiser_request.approved', 'organiser_request.declined',
    'profile.verified', 'profile.unverified',
    'page.edit_approved', 'page.edit_rejected', 'page.member_added', 'page.owner_changed',
    'transfer.started', 'transfer.accepted', 'transfer.declined',
    'event.cancelled_for_you', 'event.rescheduled', 'event.tomorrow',
    'comment.reply', 'comment.on_your_event'
  )),
  -- Names, slugs, handles, a reason - never an email address, an admin-only note, or another
  -- user's reaction (FR-NOTIF-9). pg_column_size, not octet_length: matches events.details's
  -- existing convention (20261201050000_events.sql) and also counts jsonb's own overhead.
  params jsonb not null default '{}'::jsonb
    check (jsonb_typeof(params) = 'object' and pg_column_size(params) <= 2048),
  link text check (link is null or (left(link, 1) = '/' and char_length(link) <= 300)),
  event_id uuid references public.events (id) on delete set null,
  page_id uuid references public.pages (id) on delete set null,
  dedupe_key text,
  count int not null default 1 check (count >= 1),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;   -- RLS scopes this to the caller's own rows

create index notifications_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_user_id_desc_idx on public.notifications (user_id, id desc);
-- Partial on read_at is null (not a plain unique constraint): #206's coalesce-while-unread pattern
-- needs `on conflict (user_id, dedupe_key) where read_at is null` to have a matching index to
-- target, and once a row is read, the same dedupe_key can legitimately start a new unread row (a
-- further reply after the first batch was seen). A permanently-unique key (the "tomorrow" reminder,
-- #203) stays idempotent some other way - a NOT EXISTS anti-join in that job's insert ... select,
-- not this index - since it must never duplicate even after the first reminder was read.
create unique index notifications_user_dedupe_unread_idx on public.notifications (user_id, dedupe_key)
  where dedupe_key is not null and read_at is null;

create policy notifications_read on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

-- ------------------------------------------------------------------------------------------------
-- Write path (FR-NOTIF-1). Internal only: no grant to anon/authenticated, called by triggers and
-- cron jobs added in #201-#203 and #206.
-- ------------------------------------------------------------------------------------------------
create function private.notify(
  p_user_id uuid,
  p_kind text,
  p_params jsonb default '{}'::jsonb,
  p_link text default null,
  p_event_id uuid default null,
  p_page_id uuid default null,
  p_dedupe_key text default null
)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_user_id is null then
    return;
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id and deleted_at is null) then
    return;
  end if;

  insert into public.notifications (user_id, kind, params, link, event_id, page_id, dedupe_key)
  values (p_user_id, p_kind, coalesce(p_params, '{}'::jsonb), p_link, p_event_id, p_page_id, p_dedupe_key)
  on conflict (user_id, dedupe_key) where dedupe_key is not null and read_at is null do nothing;
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- Read path (FR-NOTIF-1, authenticated only, own rows; a null id list means "all of them").
-- ------------------------------------------------------------------------------------------------
create function public.notification_unread_count()
returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.notifications
  where user_id = (select auth.uid()) and read_at is null;
$$;

create function public.mark_notifications_read(p_ids bigint[] default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.notifications
  set read_at = now()
  where user_id = v_uid and read_at is null
    and (p_ids is null or id = any(p_ids));
end;
$$;

create function public.delete_notifications(p_ids bigint[] default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  delete from public.notifications
  where user_id = v_uid and (p_ids is null or id = any(p_ids));
end;
$$;

-- ------------------------------------------------------------------------------------------------
-- FR-NOTIF-8: daily retention - 90 days, and at most 200 rows per user (oldest first). Internal
-- only; run by pg_cron, not reachable through the API.
-- ------------------------------------------------------------------------------------------------
create function private.cleanup_notifications()
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from public.notifications where created_at < now() - interval '90 days';

  delete from public.notifications n
  using (
    select id from (
      select id, row_number() over (partition by user_id order by id desc) as rn
      from public.notifications
    ) ranked
    where ranked.rn > 200
  ) excess
  where n.id = excess.id;
end;
$$;

select cron.schedule('notifications-cleanup', '17 19 * * *', 'select private.cleanup_notifications()');

-- ------------------------------------------------------------------------------------------------
-- Privileges
-- ------------------------------------------------------------------------------------------------
revoke execute on all functions in schema private, public from public;
grant execute on function
  public.notification_unread_count(),
  public.mark_notifications_read(bigint[]),
  public.delete_notifications(bigint[])
to authenticated;
