-- In-app notifications: "event tomorrow" reminder job and opt-out (FR-NOTIF-4, #203).
--
-- The high-volume case the 95-a-day email cap can't carry (NFR-COST-3-adjacent reasoning from
-- 20261214010000_status_emails.sql) - this is in-app only, never an email.

-- ------------------------------------------------------------------------------------------------
-- Opt-out (owner-writable through profile_private's existing RLS: own row only, same pattern as
-- show_interested, 20261213000000_profile_show_interested.sql). Default on.
-- ------------------------------------------------------------------------------------------------
alter table public.profile_private add column notify_reminders boolean not null default true;

grant insert (notify_reminders) on public.profile_private to authenticated;
grant update (notify_reminders) on public.profile_private to authenticated;

-- ------------------------------------------------------------------------------------------------
-- The job: every Interested/Going reaction on an approved, non-canceled event starting the next
-- calendar day in Asia/Colombo, for a user who hasn't opted out. Idempotent regardless of read
-- state (a NOT EXISTS anti-join, not the notifications table's partial-unread unique index - see
-- 20261220010000_notifications.sql's comment on notifications_user_dedupe_unread_idx): a second
-- run, even after the first reminder was read, must still write nothing new for the same event.
-- ------------------------------------------------------------------------------------------------
create function private.send_event_tomorrow_reminders()
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  insert into public.notifications (user_id, kind, params, link, event_id, dedupe_key)
  select r.user_id, 'event.tomorrow',
    jsonb_build_object('title', e.title, 'slug', e.slug), '/e/' || e.slug, e.id,
    'tomorrow:' || e.id::text
  from public.reactions r
  join public.events e on e.id = r.event_id
  join public.profiles p on p.id = r.user_id and p.deleted_at is null
  left join public.profile_private pp on pp.user_id = r.user_id
  where e.status = 'approved'
    and e.cancelled_at is null
    and e.starts_at > now()                                                   -- a late run skips a past event
    and (e.starts_at at time zone 'Asia/Colombo')::date
        = (now() at time zone 'Asia/Colombo')::date + 1
    and coalesce(pp.notify_reminders, true)
    and not exists (
      select 1 from public.notifications n
      where n.user_id = r.user_id and n.dedupe_key = 'tomorrow:' || e.id::text
    );
end;
$$;

select cron.schedule('event-tomorrow-reminders', '30 12 * * *', 'select private.send_event_tomorrow_reminders()');

revoke execute on all functions in schema private, public from public;
