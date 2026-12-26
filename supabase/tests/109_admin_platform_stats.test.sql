-- Platform totals for Admin > Analytics (FR-ADM-15).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- The local seed has rows of its own, so every assertion compares against a "before" snapshot.
insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Stats Boss"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');
update public.profiles set role = 'other', onboarded_at = now(), age_confirmed_at = now()
where id = '10000000-0000-4000-8000-000000000001';

create function pg_temp.stats_as_admin() returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims',
    '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
  v := public.admin_platform_stats();
  perform set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create temp table snap (label text primary key, s jsonb);
insert into snap values ('before', pg_temp.stats_as_admin());

-- Users 2..8: student, organiser, professional, other, prefers not to say, setup unfinished, and a
-- student who joined long ago.
insert into auth.users (id, email, raw_user_meta_data)
select ('10000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@test.local',
       jsonb_build_object('full_name', 'User ' || n)
from generate_series(2, 8) n;
update public.profiles set onboarded_at = now(), age_confirmed_at = now(),
  role = case right(id::text, 1) when '2' then 'student' when '3' then 'organiser'
              when '4' then 'professional' when '5' then 'other' when '8' then 'student' end
where id::text like '10000000-0000-4000-8000-00000000000%' and right(id::text, 1) in ('2', '3', '4', '5', '6', '8');
alter table public.profiles disable trigger user;
update public.profiles set created_at = now() - interval '60 days' where id = '10000000-0000-4000-8000-000000000008';
alter table public.profiles enable trigger user;

-- Active: 2 by sign-in, 3 by a session still refreshing after an old sign-in. 4 is stale on both.
update auth.users set last_sign_in_at = now() - interval '2 days' where id = '10000000-0000-4000-8000-000000000002';
update auth.users set last_sign_in_at = now() - interval '50 days'
where id in ('10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000004');
insert into auth.sessions (id, user_id, created_at, updated_at, refreshed_at, aal) values
  (gen_random_uuid(), '10000000-0000-4000-8000-000000000003', now() - interval '50 days', now(),
   (now() - interval '1 day') at time zone 'utc', 'aal1'),
  (gen_random_uuid(), '10000000-0000-4000-8000-000000000004', now() - interval '50 days', now(),
   (now() - interval '40 days') at time zone 'utc', 'aal1');

insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000003', 'organiser');

-- User 3 owns both pages; user 2 is an admin of both and user 4 of one.
insert into public.pages (id, handle, name, type, description, status, verified, created_by) values
  ('20000000-0000-4000-8000-000000000001', 'statsclub', 'Stats Club', 'university_club', 'For the stats tests.',
   'approved', true, '10000000-0000-4000-8000-000000000003'),
  ('20000000-0000-4000-8000-000000000002', 'statsco', 'Stats Co', 'company', 'For the stats tests.',
   'pending', false, '10000000-0000-4000-8000-000000000003');
insert into public.page_members (page_id, user_id, role) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'owner'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', 'owner'),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'admin'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'admin'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'admin')
on conflict do nothing;
insert into public.page_follows (user_id, page_id) values
  ('10000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000001');

-- Events 1..6: upcoming, held, canceled, pending, rejected, removed for abuse.
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
  status, cancelled_at, removed_at, submitted_by, approved_at)
select ('30000000-0000-4000-8000-00000000000' || n)::uuid, 'meetups', '{web}', 'Stats Event ' || n,
       'An event used by the platform stats tests.',
       now() + case when n = 2 then -2 else 2 end * interval '1 day',
       now() + case when n = 2 then -1 else 3 end * interval '1 day',
       'online', 'none',
       case when n <= 3 then 'approved' when n = 5 then 'rejected' else 'pending' end,
       case when n = 3 then now() end, case when n = 6 then now() end,
       '10000000-0000-4000-8000-000000000003', case when n <= 3 then now() end
from generate_series(1, 6) n;
insert into public.reactions (user_id, event_id, kind) values
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'going'),
  ('10000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000001', 'interested'),
  ('10000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000001', 'interested');
select set_config('request.jwt.claims',
  '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
insert into public.comments (event_id, body) values
  ('30000000-0000-4000-8000-000000000001', 'Visible'),
  ('30000000-0000-4000-8000-000000000001', 'To be hidden'),
  ('30000000-0000-4000-8000-000000000001', 'To be deleted');
select set_config('request.jwt.claims', '', true);
update public.comments set hidden = true where body = 'To be hidden';
update public.comments set deleted_at = now(), body = null where body = 'To be deleted';

insert into snap values ('after', pg_temp.stats_as_admin());
create function pg_temp.grew(p_group text, p_key text) returns integer language sql as $$
  select (a.s -> p_group ->> p_key)::int - (b.s -> p_group ->> p_key)::int
  from snap a, snap b where a.label = 'after' and b.label = 'before';
$$;

select is(pg_temp.grew(g, k), n, g || '.' || k || ': ' || why)
from (values
  ('accounts', 'total', 7, 'every new account'),
  ('accounts', 'new_30d', 6, 'not the one that joined 60 days ago'),
  ('accounts', 'student', 2, 'by chosen role'),
  ('accounts', 'organiser', 1, 'by chosen role'),
  ('accounts', 'professional', 1, 'by chosen role'),
  ('accounts', 'other', 1, 'by chosen role'),
  ('accounts', 'undisclosed', 1, 'finished setup without a role'),
  ('accounts', 'setup_unfinished', 1, 'never finished setup'),
  ('accounts', 'active_30d', 2, 'recent sign-in or recently refreshed session'),
  ('roles', 'admins', 0, 'unchanged'),
  ('roles', 'approved_organisers', 1, 'the granted role, not the chosen one'),
  ('pages', 'total', 2, 'any status'),
  ('pages', 'approved', 1, 'live pages'),
  ('pages', 'pending', 1, 'waiting pages'),
  ('pages', 'rejected', 0, 'none rejected'),
  ('pages', 'verified', 1, 'verified pages'),
  ('pages', 'university_club', 1, 'by type'),
  ('pages', 'company', 1, 'by type'),
  ('page_team', 'owners', 1, 'an owner of two pages counts once'),
  ('page_team', 'admins', 2, 'an admin of two pages counts once'),
  ('events', 'total', 6, 'any status'),
  ('events', 'upcoming', 1, 'live and not over'),
  ('events', 'held', 1, 'live and over'),
  ('events', 'cancelled', 1, 'canceled is not upcoming'),
  ('events', 'pending', 1, 'removed for abuse is not waiting for review'),
  ('events', 'rejected', 1, 'rejected'),
  ('events', 'removed', 1, 'removed for abuse'),
  ('engagement', 'interested', 2, 'reactions by kind'),
  ('engagement', 'going', 1, 'reactions by kind'),
  ('engagement', 'comments', 1, 'hidden and deleted comments do not count'),
  ('engagement', 'follows', 1, 'page follows')) as t (g, k, n, why);

select is((s -> 'accounts' ->> 'total')::int,
  (select sum((s -> 'accounts' ->> k)::int)::int
   from unnest(array['student', 'organiser', 'professional', 'other', 'undisclosed', 'setup_unfinished']) k),
  'account groups add up to the total') from snap where label = 'after';
select is((s -> 'pages' ->> 'total')::int,
  (select sum((s -> 'pages' ->> k)::int)::int
   from unnest(array['university_club', 'company', 'community', 'event_series']) k),
  'page types add up to the total') from snap where label = 'after';
select is((s -> 'events' ->> 'total')::int,
  (select sum((s -> 'events' ->> k)::int)::int
   from unnest(array['upcoming', 'held', 'cancelled', 'pending', 'rejected', 'removed']) k),
  'event groups add up to the total') from snap where label = 'after';
select ok((select s::text from snap where label = 'after') !~ '0000-4000|@', 'no ids or emails in the answer');

-- Who can call it.
set local role anon;
select throws_ok('select public.admin_platform_stats()', '42501', null, 'anon cannot read platform stats');
reset role;
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
select throws_ok('select public.admin_platform_stats()', '42501', null, 'a signed-in user cannot read platform stats');
select set_config('request.jwt.claims',
  '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
select throws_ok('select public.admin_platform_stats()', '42501', null, 'an approved organizer cannot read platform stats');
select set_config('request.jwt.claims',
  '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
select lives_ok('select public.admin_platform_stats()', 'an admin can');
reset role;

select * from finish();
rollback;
