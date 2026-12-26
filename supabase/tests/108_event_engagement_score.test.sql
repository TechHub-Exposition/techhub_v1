-- Feed order by engagement (FR-DISC-12).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data)
select ('10000000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '@test.local',
       jsonb_build_object('full_name', 'User ' || n)
from generate_series(1, 5) n;
update public.profiles set age_confirmed_at = now();

insert into public.pages (id, handle, name, type, description, status, created_by) values
  ('20000000-0000-4000-8000-000000000001', 'rankclub', 'Rank Club', 'community', 'A club for ranking tests.',
   'approved', '10000000-0000-4000-8000-000000000001');
-- User 1 submits and owns the page; user 2 is a page admin.
insert into public.page_members (page_id, user_id, role) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'owner'),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'admin')
on conflict do nothing;

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
  status, submitted_by, host_page_id, approved_at)
select ('30000000-0000-4000-8000-00000000000' || n)::uuid, 'meetups', '{web}', 'Rank Event ' || n,
       'An event used by the ranking tests.', now() + n * interval '1 day', now() + n * interval '1 day' + interval '2 hours',
       'online', 'none', 'approved', '10000000-0000-4000-8000-000000000001',
       '20000000-0000-4000-8000-000000000001', now()
from generate_series(1, 4) n;

-- Event 1: nothing. Event 2: one reaction. Event 3: one reaction and one commenter.
-- Event 4: two reactions (one of each kind).
insert into public.reactions (user_id, event_id, kind) values
  ('10000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000002', 'interested'),
  ('10000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000003', 'going'),
  ('10000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000004', 'going'),
  ('10000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000004', 'interested');
do $$
declare c record;
begin
  for c in select * from (values
    (3, 3, 'First'), (3, 3, 'Again'), (1, 1, 'From the submitter'), (1, 2, 'From a page admin'),
    (1, 4, 'To be hidden'), (1, 5, 'To be deleted')) as t (event_no, user_no, body)
  loop
    -- Comments always belong to the signed-in user, so sign in as each author.
    perform set_config('request.jwt.claims',
      format('{"sub": "10000000-0000-4000-8000-00000000000%s", "role": "authenticated"}', c.user_no), true);
    insert into public.comments (event_id, body)
    values (('30000000-0000-4000-8000-00000000000' || c.event_no)::uuid, c.body);
  end loop;
  perform set_config('request.jwt.claims', '', true);
end;
$$;
update public.comments set hidden = true where body = 'To be hidden';
update public.comments set deleted_at = now(), body = null where body = 'To be deleted';

set local role anon;
select is((select public.engagement_score(e) from public.events e where e.title = 'Rank Event 1'), 0::bigint,
  'comments by the event team, hidden and deleted comments do not count');
select is((select public.engagement_score(e) from public.events e where e.title = 'Rank Event 3'), 1000001::bigint,
  'a person who comments twice counts once');
select is((select public.engagement_score(e) from public.events e where e.title = 'Rank Event 4'), 2000000::bigint,
  'Interested and Going both count');
select results_eq(
  $$ select e.title from public.events e where e.title like 'Rank Event %'
     order by public.engagement_score(e) desc, e.starts_at $$,
  array['Rank Event 4', 'Rank Event 3', 'Rank Event 2', 'Rank Event 1'],
  'reactions first, commenters break ties, then soonest');
select throws_ok('select count(*) from public.reactions', '42501', null, 'reactions stay unreadable to anon');
reset role;

-- A forged row must not reveal anything about an event that isn't public.
select set_config('test.row', (select e::text from public.events e where e.title = 'Rank Event 4'), true);
update public.events set status = 'pending' where title = 'Rank Event 4';
set local role anon;
select is(public.engagement_score(current_setting('test.row')::public.events), 0::bigint,
  'a non-approved event scores 0 even when its row is passed by hand');
reset role;

select * from finish();
rollback;
