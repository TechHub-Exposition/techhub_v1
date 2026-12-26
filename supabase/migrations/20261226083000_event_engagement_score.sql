-- FR-DISC-12: order upcoming events by real engagement.
--
-- A computed column: PostgREST can select, filter and sort `events` by it, so the feed query keeps
-- its filters and keyset pagination. One number, so the cursor stays small:
--   people who marked Interested or Going * 1,000,000 + people who commented (max 999,999)
-- Reactions always win; comments only break ties.
--
-- "Real" engagement: each person counts once as a commenter however often they post. Hidden and
-- deleted comments, and comments by the event's own team, don't count.
--
-- SECURITY DEFINER because reactions are private per user (FR-RX-3). It returns a total only, and
-- only for approved events: the row argument can be forged through /rpc, so status is read again.
create function public.engagement_score(event public.events)
returns bigint
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select (select count(*) from public.reactions r where r.event_id = e.id) * 1000000
      + least((
          select count(distinct c.author_id)
          from public.comments c
          where c.event_id = e.id
            and c.deleted_at is null
            and not c.hidden
            and c.author_id is distinct from e.submitted_by
            and not exists (
              select 1 from public.page_members m
              where m.page_id = e.host_page_id and m.user_id = c.author_id)
        ), 999999)
    from public.events e
    where e.id = (event).id and e.status = 'approved'), 0);
$$;

revoke execute on function public.engagement_score(public.events) from public;
grant execute on function public.engagement_score(public.events) to anon, authenticated;
