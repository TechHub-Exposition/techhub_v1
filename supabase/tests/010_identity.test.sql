-- Identity: user_roles, profiles, profile_private, institution requests, lookup tables, audit log.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local',
   '{"full_name": "Alice Perera", "avatar_url": "https://example.com/a.png"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Alice Perera"}'),
  ('10000000-0000-4000-8000-000000000004', 'carol@test.local', '{"full_name": "Techhub Admin", "picture": "http://insecure/x.png"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');

-- Profile creation (FR-AUTH-2)
select is((select handle from public.profiles where id = '10000000-0000-4000-8000-000000000002'), 'alice_perera',
  'a handle is suggested from the name');
select is((select handle from public.profiles where id = '10000000-0000-4000-8000-000000000003'), 'alice_perera2',
  'handle collisions get a numeric suffix');
select is((select handle from public.profiles where id = '10000000-0000-4000-8000-000000000004'), 'user',
  'a reserved name does not become a handle');
select is((select avatar_url from public.profiles where id = '10000000-0000-4000-8000-000000000002'),
  'https://example.com/a.png', 'the avatar comes from the provider');
select is((select avatar_url from public.profiles where id = '10000000-0000-4000-8000-000000000004'), null,
  'non-https avatars are dropped');
update auth.users set raw_user_meta_data = '{"full_name": "Alice Perera", "avatar_url": "https://example.com/new.png"}'
  where id = '10000000-0000-4000-8000-000000000002';
select is((select avatar_url from public.profiles where id = '10000000-0000-4000-8000-000000000002'),
  'https://example.com/new.png', 'the avatar refreshes at sign-in');
select ok(exists (select 1 from public.profile_private where user_id = '10000000-0000-4000-8000-000000000002'
                  and not show_institution and not show_going),
  'private fields exist with both privacy switches off');

-- anon
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select count(*) from public.profiles where handle = 'alice_perera')::int, 1, 'anon reads public profiles');
select throws_ok($$ select deleted_at from public.profiles $$, '42501', null, 'anon cannot read deleted_at');
select throws_ok($$ select * from public.profile_private $$, '42501', null, 'anon has no access to profile_private');
select throws_ok($$ select * from public.user_roles $$, '42501', null, 'anon cannot read user_roles');
select throws_ok($$ select * from public.audit_log $$, '42501', null, 'anon cannot read audit_log');
select is((select count(*) from public.event_types)::int, 8, 'anon reads event types');
select throws_ok($$ insert into public.topics (slug, name) values ('x-topic', 'X') $$, '42501', null, 'anon cannot write topics');
reset role;

-- user
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.user_roles (user_id, role) values (auth.uid(), 'admin') $$,
  '42501', null, 'a user cannot insert into user_roles (SEC-2)');
select throws_ok($$ update public.profiles set verified = true where id = auth.uid() $$,
  '42501', null, 'a user cannot set verified on their profile');
select is((select count(*) from public.profile_private)::int, 1, 'a user sees only their own private row');
select is((select count(*) from public.audit_log)::int, 0, 'a user cannot read audit_log');
select throws_ok($$ update public.audit_log set action = 'x' $$, '42501', null, 'audit_log cannot be updated');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'audit_log cannot be deleted');
select throws_ok($$ insert into public.institutions (slug, name, kind) values ('fake-uni', 'Fake University', 'university') $$,
  '42501', null, 'a user cannot insert institutions (FR-INST-1)');
select throws_ok($$ insert into public.topics (slug, name) values ('x-topic', 'X Topic') $$,
  '42501', null, 'a user cannot insert topics (RLS)');
select throws_ok($$ update public.profiles set handle = 'admin_bob' where id = auth.uid() $$,
  '22023', 'reserved_handle', 'reserved handles are refused (FR-PRO-2)');
select throws_ok($$ update public.profiles set handle = 'alice_perera' where id = auth.uid() $$,
  '23505', null, 'duplicate handles are refused');
select throws_ok($$ update public.profiles set handle = 'Bob_Upper' where id = auth.uid() $$,
  '23514', null, 'handles are lowercase only');
select lives_ok($$ update public.profiles set handle = 'bob_new' where id = auth.uid() $$, 'first handle change');
select throws_ok($$ update public.profiles set handle = 'bob_newer' where id = auth.uid() $$,
  'P0001', 'rate_limited', 'a second handle change within 30 days fails');
select throws_ok($$ update public.profiles set display_name = 'Techhub Admin ✓' where id = auth.uid() $$,
  '22023', 'reserved_name', 'display names cannot claim authority (FR-AUTH-9)');
select throws_ok($$ update public.profiles set links = '{"linkedin": "https://evil.example/in/bob"}' where id = auth.uid() $$,
  '23514', null, 'LinkedIn links must be linkedin.com/in/ (FR-PRO-4)');
select lives_ok($$ update public.profiles set links = '{"linkedin": "https://www.linkedin.com/in/bob", "github": "https://github.com/bob"}',
                     bio = 'Hello' where id = auth.uid() $$, 'valid links save');
update public.profiles set bio = 'Not mine' where id = '10000000-0000-4000-8000-000000000002';
select lives_ok($$ update public.profile_private set interests = '{ai-ml,web}', city = 'kandy', show_going = true $$,
  'a user edits their private fields');
select throws_ok($$ update public.profile_private set interests = '{not-a-topic}' $$,
  '22023', 'unknown_topic', 'interests must be topics');
update public.profile_private set city = 'galle' where user_id = '10000000-0000-4000-8000-000000000002';
-- institution requests (FR-INST-3)
select lives_ok($$ insert into public.institution_requests (name)
                   select 'Some Institute ' || g from generate_series(1, 3) g $$, 'three requests a day');
select throws_ok($$ insert into public.institution_requests (name) values ('Fourth Institute') $$,
  'P0001', 'rate_limited', 'the fourth request in a day fails');
select throws_ok($$ insert into public.institution_requests (name, status) values ('Forged', 'accepted') $$,
  '42501', null, 'a user cannot set the request status');
reset role;
select is((select bio from public.profiles where id = '10000000-0000-4000-8000-000000000002'), null,
  'a user cannot edit someone else''s profile');
select is((select city from public.profile_private where user_id = '10000000-0000-4000-8000-000000000002'), null,
  'a user cannot edit someone else''s private fields');

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.profile_private where user_id = '10000000-0000-4000-8000-000000000003')::int, 0,
  'another user gets zero rows from profile_private (FR-PRO-6)');
select is((select count(*) from public.institution_requests)::int, 0, 'another user cannot read institution requests');
reset role;

-- admin
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.topics (slug, name, sort) values ('quantum', 'Quantum', 500) $$, 'admin adds a topic');
select lives_ok($$ insert into public.event_subtypes (type, slug, name) values ('hackathons', 'ideathon', 'Ideathon') $$,
  'admin adds a subtype (FR-TYPE-15)');
select throws_ok($$ update public.event_subtypes set details_schema = '{}' where slug = 'ideathon' $$,
  '42501', null, 'admins cannot change a subtype schema through the API');
select throws_ok($$ insert into public.event_types (slug, name) values ('new-type', 'New type') $$,
  '42501', null, 'event types are written by migrations only');
select throws_ok($$ delete from public.topics where slug = 'web' and exists (select 1 from public.events where topics @> '{web}') $$,
  '23503', 'topic_in_use', 'a topic in use cannot be deleted');
select ok((select count(*) from public.profile_private) >= 4, 'admins can read private fields for support');
select is((select count(*) from public.audit_log where action = 'user_roles.insert')::int >= 1, true,
  'role grants are audited (SEC-10)');
select lives_ok($$ select public.resolve_institution_request(
                     (select id from public.institution_requests where name = 'Some Institute 1'), 'accept') $$,
  'admin accepts an institution request');
reset role;
select is((select i.name from public.profile_private pp join public.institutions i on i.id = pp.institution_id
           where pp.user_id = '10000000-0000-4000-8000-000000000003'), 'Some Institute 1',
  'accepting creates the institution and links the user (FR-ADM-10)');

-- merge_institution (FR-ADM-10): every path column that can point at an institution moves to the
-- target, same single-column UPDATE for each (pages.institution_id and events.host_institution_id
-- follow the identical pattern, not both re-tested here).
insert into public.pages (handle, name, type, description, status, owner_id, approved_at, institution_id) values
  ('inst_merge_page', 'Institution Merge Page', 'community', 'Fixture for merge_institution.', 'approved',
   '10000000-0000-4000-8000-000000000003', now(), (select id from public.institutions where slug = 'cinec'));
update public.profile_private set institution_id = (select id from public.institutions where slug = 'cinec')
  where user_id = '10000000-0000-4000-8000-000000000003';
-- An approved event hosted by the institution: events is the one table whose UPDATE runs extra
-- triggers (validation, re-review, audit), so the merge must get through them unchanged.
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, created_by, approved_by, approved_at, host_institution_id) values
  ('40000000-0000-4000-8000-0000000000a1', 'meetups', '{web}', 'Institution Merge Event',
   'An approved event hosted by the institution being merged.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003',
   '10000000-0000-4000-8000-000000000001', now(), (select id from public.institutions where slug = 'cinec'));
update public.institution_requests set institution_id = (select id from public.institutions where slug = 'cinec'),
  status = 'accepted' where name = 'Some Institute 2';

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.merge_institution(
                     (select id from public.institutions where slug = 'cinec'),
                     (select id from public.institutions where slug = 'horizon-campus')) $$,
  '42501', null, 'a non-admin cannot merge institutions');
reset role;

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.merge_institution(
                     (select id from public.institutions where slug = 'cinec'),
                     (select id from public.institutions where slug = 'cinec')) $$,
  '22023', 'same_institution', 'merging an institution into itself fails');
select throws_ok($$ select public.merge_institution('00000000-0000-4000-8000-000000000099'::uuid,
                     (select id from public.institutions where slug = 'horizon-campus')) $$,
  'P0002', 'not_found', 'merging a non-existent institution fails');
select lives_ok($$ select public.merge_institution(
                     (select id from public.institutions where slug = 'cinec'),
                     (select id from public.institutions where slug = 'horizon-campus')) $$,
  'admin merges two institutions');
reset role;

select is((select count(*) from public.institutions where slug = 'cinec')::int, 0, 'the merged institution is gone');
select is((select institution_id from public.pages where handle = 'inst_merge_page'),
  (select id from public.institutions where slug = 'horizon-campus'),
  'the page''s institution moves to the target');
select is((select host_institution_id from public.events where id = '40000000-0000-4000-8000-0000000000a1'),
  (select id from public.institutions where slug = 'horizon-campus'),
  'the event''s host institution moves to the target');
select is((select status from public.events where id = '40000000-0000-4000-8000-0000000000a1'), 'approved',
  'the merge does not send the event back to review');
select is((select institution_id from public.profile_private where user_id = '10000000-0000-4000-8000-000000000003'),
  (select id from public.institutions where slug = 'horizon-campus'),
  'the profile''s institution moves to the target');
select is((select institution_id from public.institution_requests where name = 'Some Institute 2'),
  (select id from public.institutions where slug = 'horizon-campus'),
  'the accepted request''s institution moves to the target');
select is((select reason from public.audit_log where action = 'institution.merged' order by at desc limit 1),
  'merge into horizon-campus', 'the merge is audited with its reason');

select * from finish();
rollback;
