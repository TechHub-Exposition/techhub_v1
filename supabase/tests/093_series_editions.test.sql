-- Event series past-edition stories (FR-SER-3, FR-SER-4, DR-29): RLS, forced status, review rules,
-- CHECKs, the 30-entry cap and the admin review RPC.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');
-- Alice owns an unverified series (hackx) and a club page; Bob owns a verified series (devfest).
insert into public.pages (id, handle, name, type, description, status, created_by, approved_at, verified) values
  ('20000000-0000-4000-8000-000000000001', 'hackx_series', 'HackX', 'event_series', 'A hackathon series.',
   'approved', '10000000-0000-4000-8000-000000000002', now(), false),
  ('20000000-0000-4000-8000-000000000002', 'alice_club', 'Alice Club', 'university_club', 'A club.',
   'approved', '10000000-0000-4000-8000-000000000002', now(), false),
  ('20000000-0000-4000-8000-000000000003', 'devfest_series', 'DevFest', 'event_series', 'A conference series.',
   'approved', '10000000-0000-4000-8000-000000000003', now(), true);
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id,
  status, submitted_by, approved_at) values
  ('30000000-0000-4000-8000-000000000001', 'hackathons', '{web}', 'HackX 2025', 'The 2025 edition of HackX.',
   now() - interval '300 days', now() - interval '299 days', 'online', 'none',
   '20000000-0000-4000-8000-000000000001', 'approved', '10000000-0000-4000-8000-000000000002', now() - interval '310 days'),
  ('30000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Club meetup', 'A meetup of another page.',
   now() + interval '3 days', now() + interval '3 days 2 hours', 'online', 'none',
   '20000000-0000-4000-8000-000000000002', 'approved', '10000000-0000-4000-8000-000000000002', now());

-- Owner of an unverified series: entries start pending ------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.series_editions (page_id, year, title, story, stats, event_id)
  values ('20000000-0000-4000-8000-000000000001', 2025, 'HackX 2025',
          '640 participants built for 36 hours.', '[{"label": "Teams", "value": "120"}]',
          '30000000-0000-4000-8000-000000000001') $$,
  'a page owner adds a past edition');
-- The client cannot choose ids; pin one as postgres so later tests can name the row.
reset role;
update public.series_editions set id = '40000000-0000-4000-8000-000000000001'
  where page_id = '20000000-0000-4000-8000-000000000001' and year = 2025;
set local role authenticated;
select is((select status from public.series_editions where id = '40000000-0000-4000-8000-000000000001'), 'pending',
  'an unverified page''s new entry is pending (FR-SER-4)');
select throws_ok($$ select created_by from public.series_editions $$,
  '42501', null, 'created_by is not readable through the API');
select throws_ok($$ insert into public.series_editions (page_id, year, title, status)
  values ('20000000-0000-4000-8000-000000000001', 2024, 'Forged', 'approved') $$,
  '42501', null, 'status is not client-writable');
select throws_ok($$ insert into public.series_editions (page_id, year, title)
  values ('20000000-0000-4000-8000-000000000001', 2025, 'Same year again') $$,
  '23505', null, 'one entry per year per series');
select throws_ok($$ insert into public.series_editions (page_id, year, title, stats)
  values ('20000000-0000-4000-8000-000000000001', 2023, 'Too many stats',
          '[{"label":"a","value":"1"},{"label":"b","value":"2"},{"label":"c","value":"3"},{"label":"d","value":"4"},{"label":"e","value":"5"}]') $$,
  '23514', null, 'a 5th stat fails the CHECK');
select throws_ok($$ insert into public.series_editions (page_id, year, title, stats)
  values ('20000000-0000-4000-8000-000000000001', 2023, 'Long stat', '[{"label":"A label that is far too long","value":"1"}]') $$,
  '23514', 'invalid_stat', 'stat labels are capped at 20 characters');
select throws_ok($$ insert into public.series_editions (page_id, year, title, recap_url)
  values ('20000000-0000-4000-8000-000000000001', 2023, 'Bad link', 'javascript:alert(1)') $$,
  '23514', null, 'a javascript: URL fails');
select throws_ok($$ insert into public.series_editions (page_id, year, title)
  values ('20000000-0000-4000-8000-000000000002', 2023, 'Not a series') $$,
  '23514', 'not_event_series', 'only event_series pages have editions');
select throws_ok($$ insert into public.series_editions (page_id, year, title, event_id)
  values ('20000000-0000-4000-8000-000000000001', 2023, 'Wrong event', '30000000-0000-4000-8000-000000000002') $$,
  '23514', 'event_not_on_page', 'a linked event must belong to the same page');
reset role;

-- Anon sees only approved entries of approved pages ---------------------------------------------
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select count(*) from public.series_editions)::int, 0, 'anon does not see pending entries');
select throws_ok($$ insert into public.series_editions (page_id, year, title)
  values ('20000000-0000-4000-8000-000000000001', 2022, 'Anon') $$,
  '42501', null, 'anon cannot insert');
reset role;

-- A non-member cannot write another page's editions ---------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.series_editions (page_id, year, title)
  values ('20000000-0000-4000-8000-000000000001', 2022, 'Intruder') $$,
  '42501', null, 'a non-member cannot insert an entry (FR-SER-3)');
update public.series_editions set title = 'Defaced' where id = '40000000-0000-4000-8000-000000000001';
select is((select count(*) from public.series_editions where page_id = '20000000-0000-4000-8000-000000000001')::int, 0,
  'a non-member cannot see or update a pending entry');
select throws_ok($$ select public.review_series_edition('40000000-0000-4000-8000-000000000001', true) $$,
  '42501', 'forbidden', 'only admins review');

-- Verified series: new entries publish; text edits stay live; link changes re-review -------------
select lives_ok($$ insert into public.series_editions (page_id, year, title, recap_url)
  values ('20000000-0000-4000-8000-000000000003', 2024, 'DevFest 2024',
          'https://example.com/recap') $$,
  'the verified page owner adds an edition');
reset role;
update public.series_editions set id = '40000000-0000-4000-8000-000000000002'
  where page_id = '20000000-0000-4000-8000-000000000003' and year = 2024;
set local role authenticated;
select is((select status from public.series_editions where id = '40000000-0000-4000-8000-000000000002'), 'approved',
  'a verified page''s new entry is approved');
update public.series_editions set story = 'Updated story.' where id = '40000000-0000-4000-8000-000000000002';
select is((select status from public.series_editions where id = '40000000-0000-4000-8000-000000000002'), 'approved',
  'a text edit on a verified page stays live');
update public.series_editions set recap_url = 'https://example.com/other' where id = '40000000-0000-4000-8000-000000000002';
select is((select status from public.series_editions where id = '40000000-0000-4000-8000-000000000002'), 'pending',
  'changing recap_url returns the entry to pending');
reset role;
select ok(exists (select 1 from public.audit_log where target_table = 'series_editions'
                  and target_id = '40000000-0000-4000-8000-000000000002' and action = 'series_edition.update'
                  and after ? 'story'), 'text edits are written to audit_log');

-- Admin review ----------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.review_series_edition('40000000-0000-4000-8000-000000000001', true) $$,
  'an admin approves a pending entry');
reset role;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select title from public.series_editions where id = '40000000-0000-4000-8000-000000000001'), 'HackX 2025',
  'anon sees the approved entry, unchanged by the non-member');
reset role;

-- An edit to a rejected entry goes back to pending ----------------------------------------------
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select public.review_series_edition('40000000-0000-4000-8000-000000000001', false, 'Needs a real story');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.series_editions set story = 'A better story.' where id = '40000000-0000-4000-8000-000000000001';
select is((select status from public.series_editions where id = '40000000-0000-4000-8000-000000000001'), 'pending',
  'editing a rejected entry resubmits it');
select lives_ok($$ delete from public.series_editions where id = '40000000-0000-4000-8000-000000000001' $$,
  'the owner removes an entry');
reset role;

-- Cap of 30 entries per series ------------------------------------------------------------------
insert into public.series_editions (page_id, year, title)
  select '20000000-0000-4000-8000-000000000001', y, 'Edition ' || y from generate_series(1990, 2019) as y;
select throws_ok($$ insert into public.series_editions (page_id, year, title)
  values ('20000000-0000-4000-8000-000000000001', 2020, 'One too many') $$,
  '23514', 'too_many_editions', 'the 31st entry fails');

select * from finish();
rollback;
