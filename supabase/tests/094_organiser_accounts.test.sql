-- Organiser accounts (FR-ORG-1..5, DR-30): requests, admin approval, revocation, and the page and
-- event rules that depend on them (FR-PAGE-2, FR-ORG-3).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('14000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('14000000-0000-4000-8000-000000000002', 'olga@test.local', '{"full_name": "Olga Organiser"}'),
  ('14000000-0000-4000-8000-000000000003', 'sam@test.local', '{"full_name": "Sam Student"}');
insert into public.user_roles (user_id, role) values ('14000000-0000-4000-8000-000000000001', 'admin');
-- A self-declared "organiser" profile role grants nothing (SEC-2).
update public.profiles set role = 'organiser' where id = '14000000-0000-4000-8000-000000000003';

select has_table('public', 'organiser_requests', 'organiser_requests exists');
select ok((select relrowsecurity from pg_class where oid = 'public.organiser_requests'::regclass),
  'organiser_requests has RLS');
select ok(not has_table_privilege('authenticated', 'public.organiser_requests', 'INSERT'),
  'no direct inserts into organiser_requests');
select ok(not has_table_privilege('authenticated', 'public.organiser_requests', 'UPDATE'),
  'no direct updates of organiser_requests');
select ok(not has_table_privilege('anon', 'public.organiser_requests', 'SELECT'),
  'anon cannot read organiser_requests');

-- Sam (student) is refused pages and host-less events ------------------------------------------
select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.pages (handle, name, type, description)
                    values ('sam_club', 'Sam Club', 'university_club', 'A club page by a student.') $$,
  '42501', 'organiser_required', 'a non-organiser cannot create a page (FR-PAGE-2)');
select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  values ('meetups', '{web}', 'Sam Just Me', 'A host-less event from a student account.', now() + interval '3 days',
    now() + interval '3 days 2 hours', 'online', 'none') $$,
  '42501', 'host_page_required', 'a non-organiser cannot submit a host-less event (FR-ORG-3)');
select is((select is_organiser from public.my_publishing_rights()), false, 'sam is not an organiser');
select throws_ok($$ select public.resolve_organiser_request(gen_random_uuid(), 'approve') $$,
  '42501', 'forbidden', 'a non-admin cannot resolve requests');
select throws_ok($$ select * from public.admin_list_organiser_requests() $$,
  '42501', 'forbidden', 'a non-admin cannot list requests');
select throws_ok($$ select * from public.admin_list_organisers() $$,
  '42501', 'forbidden', 'a non-admin cannot list organisers');

-- Olga requests organiser status ---------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
select throws_ok($$ select public.request_organiser('Olga Org', 'Chair', 'http://example.com') $$,
  '23514', null, 'the request link must be https');
select lives_ok($$ select public.request_organiser('  Olga Org  ', 'Chair, IEEE SB', 'https://example.com') $$,
  'a user requests organiser status (FR-ORG-1)');
select is((select org_name from public.organiser_requests where user_id = '14000000-0000-4000-8000-000000000002'),
  'Olga Org', 'the organisation name is trimmed');
select throws_ok($$ select public.request_organiser('Olga Org', 'Chair') $$,
  '23505', 'request_open', 'one open request at a time');
select throws_ok($$ insert into public.pages (handle, name, type, description)
                    values ('olga_hub', 'Olga Hub', 'community', 'A page before approval.') $$,
  '42501', 'organiser_required', 'an open request grants nothing yet');
reset role;

select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.organiser_requests)::int, 0, 'users cannot read others'' requests');
select lives_ok($$ select public.request_organiser('Sam Club', 'Member') $$, 'sam also requests');
reset role;

-- Admin resolves -------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.admin_list_organiser_requests('open'))::int, 2, 'admin lists open requests');
select throws_ok($$ select public.resolve_organiser_request(
    (select id from public.organiser_requests where user_id = '14000000-0000-4000-8000-000000000003'), 'decline') $$,
  '22023', 'reason_required', 'declining needs a reason');
select lives_ok($$ select public.resolve_organiser_request(
    (select id from public.organiser_requests where user_id = '14000000-0000-4000-8000-000000000003'), 'decline',
    'Ask your club''s page owner to add you.') $$,
  'admin declines a request');
select lives_ok($$ select public.resolve_organiser_request(
    (select id from public.organiser_requests where user_id = '14000000-0000-4000-8000-000000000002'), 'approve') $$,
  'admin approves a request (FR-ORG-4)');
select throws_ok($$ select public.resolve_organiser_request(
    (select id from public.organiser_requests where user_id = '14000000-0000-4000-8000-000000000002'), 'approve') $$,
  '22023', 'request_not_open', 'a resolved request cannot be resolved again');
select is((select count(*) from public.admin_list_organisers())::int, 1, 'admin lists organisers');
reset role;
select ok(exists (select 1 from public.user_roles
                  where user_id = '14000000-0000-4000-8000-000000000002' and role = 'organiser'),
  'approval grants the organiser role');
select is((select count(*) from public.audit_log where action = 'organiser_request.approved')::int, 1,
  'the approval is audited');

-- Sam sees the decline reason; Olga creates a page ------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is((select decline_reason from public.organiser_requests), 'Ask your club''s page owner to add you.',
  'the requester reads their decline reason');
reset role;

select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select is((select is_organiser from public.my_publishing_rights()), true, 'olga is an organiser');
select throws_ok($$ select public.request_organiser('Olga Org', 'Chair') $$,
  '22023', 'already_organiser', 'an organiser cannot request again');
select lives_ok($$ insert into public.pages (handle, name, type, description)
                   values ('olga_hub', 'Olga Hub', 'community', 'A page by an approved organiser.') $$,
  'an organiser creates a page');
select is((select status from public.pages where handle = 'olga_hub'), 'pending',
  'an organiser''s page still goes to review');
select throws_ok($$ select public.revoke_organiser('14000000-0000-4000-8000-000000000002', 'self') $$,
  '42501', 'forbidden', 'a non-admin cannot revoke');
reset role;
update public.pages set status = 'approved', approved_at = now() where handle = 'olga_hub';

-- Olga adds Sam as a page admin; Sam can now submit under that page only ------------------------
select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.add_page_member((select id from public.pages where handle = 'olga_hub'), 'sam_student', 'admin') $$,
  'the owner adds a student as page admin');
reset role;

select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok(format($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode, host_page_id)
  values ('meetups', '{web}', 'Sam Page Meetup', 'An event posted by a page admin under the page.',
    now() + interval '3 days', now() + interval '3 days 2 hours', 'online', 'none', %L) $$,
  (select id from public.pages where handle = 'olga_hub')),
  'a page admin submits an event under the page (FR-ORG-3)');
select throws_ok($$ update public.events set host_page_id = null where title = 'Sam Page Meetup' $$,
  '42501', 'host_page_required', 'a non-admin cannot detach an event from its page');
select throws_ok($$ insert into public.pages (handle, name, type, description)
                    values ('sam_club2', 'Sam Club', 'university_club', 'Still not an organiser.') $$,
  '42501', 'organiser_required', 'being a page admin does not allow creating pages');
reset role;

-- Admin revokes; admins keep creating pages and host-less events -----------------------------------
select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.revoke_organiser('14000000-0000-4000-8000-000000000002', '') $$,
  '22023', 'reason_required', 'revoking needs a reason');
select lives_ok($$ select public.revoke_organiser('14000000-0000-4000-8000-000000000002', 'Left the club') $$,
  'admin revokes organiser status (FR-ORG-5)');
select throws_ok($$ select public.revoke_organiser('14000000-0000-4000-8000-000000000002', 'Again') $$,
  'P0002', 'not_found', 'revoking a non-organiser is refused');
select lives_ok($$ insert into public.pages (handle, name, type, description)
                   values ('admin_made', 'Admin Made', 'company', 'Created by a Techhub admin.') $$,
  'an admin creates a page');
select lives_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode)
  values ('meetups', '{web}', 'Admin Host-less', 'An admin-created event with no host page.', now() + interval '3 days',
    now() + interval '3 days 2 hours', 'online', 'none') $$,
  'an admin creates a host-less event');
reset role;
select is((select reason from public.audit_log where action = 'user_roles.delete'
           and target_id = '14000000-0000-4000-8000-000000000002'), 'Left the club', 'the revoke is audited with its reason');
select ok(exists (select 1 from public.page_members m join public.pages p on p.id = m.page_id
                  where p.handle = 'olga_hub' and m.user_id = '14000000-0000-4000-8000-000000000002' and m.role = 'owner'),
  'revoking keeps the pages the user already owns');

select set_config('request.jwt.claims', '{"sub": "14000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ insert into public.pages (handle, name, type, description)
                    values ('olga_two', 'Olga Two', 'community', 'After revocation.') $$,
  '42501', 'organiser_required', 'a revoked organiser cannot create pages');
reset role;

select * from finish();
rollback;
