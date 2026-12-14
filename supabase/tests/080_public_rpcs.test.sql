-- Public read RPCs (get_public_profile, search_events, institution_feed) and articles (T3).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}');
insert into public.user_roles (user_id, role) values
  ('10000000-0000-4000-8000-000000000001', 'admin'),
  ('10000000-0000-4000-8000-000000000002', 'author');
update public.profiles set handle = 'alice_rpc' where id = '10000000-0000-4000-8000-000000000002';
update public.profile_private set institution_id = (select id from public.institutions where slug = 'sliit'),
  city = 'malabe' where user_id = '10000000-0000-4000-8000-000000000002';
-- Reacting needs age_confirmed_at set (FR-RX age gate, 20261207000000_reaction_age_gate.sql).
update public.profiles set age_confirmed_at = now() where id = '10000000-0000-4000-8000-000000000002';

insert into public.events (id, type, subtype, topics, title, summary, starts_at, ends_at, mode, venue_name, city,
  registration_mode, price_lkr, host_institution_id, status, submitted_by, approved_at) values
  ('30000000-0000-4000-8000-000000000001', 'hackathons', 'ctf', '{security}', 'Zebra Capture The Flag',
   'A security CTF hosted at a university in Malabe.', now() + interval '5 days', now() + interval '6 days',
   'in_person', 'Main hall', 'malabe', 'none', 0, (select id from public.institutions where slug = 'sliit'),
   'approved', '10000000-0000-4000-8000-000000000003', now()),
  ('30000000-0000-4000-8000-000000000002', 'meetups', null, '{web}', 'Zebra Pending Meetup',
   'A pending meetup that must not appear in search.', now() + interval '5 days', now() + interval '5 days 2 hours',
   'online', null, null, 'none', null, null, 'pending', '10000000-0000-4000-8000-000000000003', null),
  ('30000000-0000-4000-8000-000000000003', 'meetups', null, '{web}', 'Zebra Past Meetup',
   'An approved meetup that already happened last month.', now() - interval '30 days', now() - interval '30 days' + interval '2 hours',
   'online', null, null, 'none', 500, null, 'approved', '10000000-0000-4000-8000-000000000003', now() - interval '40 days');
-- FR-DISC-4: description and host page name are searchable; a pending page's name is not.
insert into public.pages (id, handle, name, type, description, status, created_by, approved_at) values
  ('20000000-0000-4000-8000-000000000001', 'quokka_devs', 'Quokka Developers', 'community',
   'Approved community page.', 'approved', '10000000-0000-4000-8000-000000000003', now()),
  ('20000000-0000-4000-8000-000000000002', 'wombat_guild', 'Wombat Guild', 'community',
   'Pending community page.', 'pending', '10000000-0000-4000-8000-000000000003', null);
insert into public.events (id, type, topics, title, summary, description_md, starts_at, ends_at, mode,
  registration_mode, host_page_id, status, submitted_by, approved_at) values
  ('30000000-0000-4000-8000-000000000004', 'meetups', '{mobile}', 'Mobile Night Colombo',
   'An evening of talks for app developers in Colombo.', 'We will build a **Flutter** app live on stage.',
   now() + interval '7 days', now() + interval '7 days 2 hours', 'online', 'none',
   '20000000-0000-4000-8000-000000000001', 'approved', '10000000-0000-4000-8000-000000000003', now()),
  ('30000000-0000-4000-8000-000000000005', 'meetups', '{web}', 'Web Night Kandy',
   'An evening of talks for web developers in Kandy.', null,
   now() + interval '8 days', now() + interval '8 days 2 hours', 'online', 'none',
   '20000000-0000-4000-8000-000000000002', 'approved', '10000000-0000-4000-8000-000000000003', now());
insert into public.reactions (user_id, event_id, kind) values
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001', 'going');

-- get_public_profile (FR-PRO-5, -6)
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select ok(public.get_public_profile('alice_rpc') is not null, 'anon reads a public profile');
select ok(not (public.get_public_profile('alice_rpc') ? 'institution'), 'institution is hidden by default');
select ok(not (public.get_public_profile('alice_rpc') ? 'going'), 'Going events are hidden by default');
select ok(not (public.get_public_profile('alice_rpc') ? 'interested'), 'Interested events are hidden by default');
select ok(not (public.get_public_profile('alice_rpc')::text ~ '@'), 'no email in the public profile (NFR-PRIV-1)');
select is(public.get_public_profile('No_Such_Handle'), null, 'unknown handles return null');
reset role;
insert into public.reactions (user_id, event_id, kind) values
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000004', 'interested'),
  ('10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000005', 'interested');
-- A cancelled event drops off the Interested list.
update public.events set cancelled_at = now() where id = '30000000-0000-4000-8000-000000000005';
update public.profile_private set show_institution = true, show_going = true, show_interested = true
  where user_id = '10000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is(public.get_public_profile('alice_rpc') -> 'institution' ->> 'slug', 'sliit', 'institution shows when opted in');
select is(jsonb_array_length(public.get_public_profile('alice_rpc') -> 'going'), 1, 'Going events show when opted in');
select is(public.get_public_profile('alice_rpc') -> 'interested' -> 0 ->> 'slug',
  (select slug from public.events where id = '30000000-0000-4000-8000-000000000004'), 'Interested shows upcoming events when opted in');
select is(jsonb_array_length(public.get_public_profile('alice_rpc') -> 'interested'), 1, 'Interested leaves out cancelled events');
select ok(not (public.get_public_profile('alice_rpc') ? 'city'), 'city is never public');

-- search_events (RLS applies; only approved)
select is((select count(*) from public.search_events(p_q => 'zebra'))::int, 1, 'search finds upcoming approved events only');
select is((select count(*) from public.search_events(p_q => 'zebra', p_from => '-infinity'))::int, 2, 'past events on request');
select is((select count(*) from public.search_events(p_type => 'hackathons', p_subtype => 'ctf', p_city => 'malabe'))::int, 1,
  'filters by type, subtype and city');
select is((select count(*) from public.search_events(p_topic => 'security', p_free => true,
           p_institution => (select id from public.institutions where slug = 'sliit')))::int, 1,
  'filters by topic, price and institution');
select is((select count(*) from public.search_events(p_q => '100%_'))::int, 0, 'LIKE wildcards in the query are escaped');
select is((select array_agg(id) from public.search_events(p_q => 'flutter')),
  array['30000000-0000-4000-8000-000000000004'::uuid], 'search matches the description (FR-DISC-4)');
select is((select array_agg(id) from public.search_events(p_q => 'quokka')),
  array['30000000-0000-4000-8000-000000000004'::uuid], 'search matches the host page name (FR-DISC-4)');
select is((select count(*) from public.search_events(p_q => 'wombat'))::int, 0,
  'a pending host page''s name does not match');
select is((select count(*) from public.search_events(p_q => 'Zebra Pending Meetup'))::int, 0,
  'pending events stay out of public search even for an exact title');
select is((select count(*) from public.search_events(p_q => 'no,such(query)'))::int, 0,
  'query punctuation is handled as search text');

-- Add the hybrid fixtures after the earlier count assertions. Their starts straddle the weekend.
reset role;
with weekend as (
  select date_trunc('week', now() at time zone 'Asia/Colombo') + interval '12 days' as saturday
)
insert into public.events (id, type, subtype, topics, title, summary, starts_at, ends_at, mode,
  venue_name, city, registration_mode, price_lkr, host_institution_id, status, submitted_by, approved_at)
select fixture.id::uuid, 'hackathons', 'ctf', '{security}', 'Oryx CTF ' || fixture.label,
  'A hybrid CTF with both local and remote participants.',
  (weekend.saturday + fixture.start_offset) at time zone 'Asia/Colombo',
  (weekend.saturday + fixture.start_offset + interval '2 hours') at time zone 'Asia/Colombo',
  'hybrid', 'Main hall', 'malabe', 'none', 0, (select id from public.institutions where slug = 'sliit'),
  'approved', '10000000-0000-4000-8000-000000000003', now()
from weekend cross join (values
  ('30000000-0000-4000-8000-000000000006', 'Friday', interval '-1 second'),
  ('30000000-0000-4000-8000-000000000007', 'Saturday', interval '0 seconds'),
  ('30000000-0000-4000-8000-000000000008', 'Monday', interval '2 days')
) as fixture(id, label, start_offset);
set local role anon;

select is((select count(*) from public.search_events(p_q => 'oryx', p_mode => 'in_person'))::int, 3,
  'hybrid events match in-person search');
select is((select count(*) from public.search_events(p_q => 'oryx', p_mode => 'online'))::int, 3,
  'hybrid events match online search');
select ok(not exists (select 1 from public.search_events(p_q => 'zebra', p_mode => 'hybrid')),
  'hybrid-only search does not include single-mode events');
select ok(exists (select 1 from public.search_events(p_type => 'hackathons', p_limit => 100) where title = 'Zebra Capture The Flag'), 'type filter alone');
select ok(exists (select 1 from public.search_events(p_subtype => 'ctf', p_limit => 100) where title = 'Zebra Capture The Flag'), 'subtype filter alone');
select ok(exists (select 1 from public.search_events(p_topic => 'security', p_limit => 100) where title = 'Zebra Capture The Flag'), 'topic filter alone');
select ok(exists (select 1 from public.search_events(p_city => 'malabe', p_limit => 100) where title = 'Zebra Capture The Flag'), 'city filter alone');
select ok(exists (select 1 from public.search_events(p_institution => (select id from public.institutions where slug = 'sliit'), p_limit => 100)
  where title = 'Zebra Capture The Flag'), 'institution filter alone');
select ok(not exists (select 1 from public.search_events(p_free => true, p_from => '-infinity', p_limit => 100) where price_lkr is distinct from 0),
  'free filter excludes paid and unspecified prices');
select is((select count(*) from public.search_events(p_q => 'flutter', p_free => true))::int, 0,
  'an event with no price is not free');
with weekend as (
  select date_trunc('week', now() at time zone 'Asia/Colombo') + interval '12 days' as saturday
)
select is((select array_agg(e.id) from weekend, public.search_events(
    p_q => 'oryx', p_type => 'hackathons', p_subtype => 'ctf', p_topic => 'security', p_city => 'malabe',
    p_institution => (select id from public.institutions where slug = 'sliit'), p_free => true, p_mode => 'online',
    p_from => weekend.saturday at time zone 'Asia/Colombo',
    p_to => (weekend.saturday + interval '2 days') at time zone 'Asia/Colombo') e),
  array['30000000-0000-4000-8000-000000000007'::uuid], 'all filters combine and the local calendar window is half-open');
reset role;

-- institution_feed (FR-INST-5)
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select ok(exists (select 1 from jsonb_array_elements(public.institution_feed() -> 'events') x
                  where x ->> 'title' = 'Zebra Capture The Flag'), 'the feed lists institution events');
select ok((public.institution_feed() ->> 'unseen_count')::int >= 1, 'unseen institution events are counted');
select lives_ok($$ select public.mark_institution_seen() $$, 'mark seen');
select is((public.institution_feed() ->> 'unseen_count')::int, 0, 'after viewing, the count is zero');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is(jsonb_array_length(public.institution_feed() -> 'events'), 0, 'no institution, empty feed');
reset role;

-- Articles (FR-ART-2, -3)
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.articles (slug, title, body_md) values ('bob-article', 'Bob writes', 'Body') $$,
  '42501', null, 'a user without the author role cannot write articles');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.articles (slug, title, excerpt, body_md) values
                   ('alice-article', 'Alice writes an article', 'Short excerpt', 'The full body.') $$,
  'an author writes an article');
select is((select status from public.articles where slug = 'alice-article'), 'pending', 'new articles are pending');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.review_article((select id from public.articles where slug = 'alice-article'), true) $$,
  'admin approves the article');
reset role;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select title from public.articles where slug = 'alice-article'), 'Alice writes an article', 'anon reads article metadata');
select throws_ok($$ select body_md from public.articles $$, '42501', null, 'anon cannot read article bodies');
select throws_ok($$ select public.get_article_body('alice-article') $$, '42501', null, 'anon cannot call get_article_body');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is(public.get_article_body('alice-article'), 'The full body.', 'logged-in users read the body');
reset role;

select * from finish();
rollback;
