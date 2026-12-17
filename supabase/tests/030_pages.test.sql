-- Pages (FR-PAGE-1..6, FR-VER-1, -4): forced pending and owner, admin-only columns, re-review,
-- rate limit, handle redirects, verification.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000001', 'admin@test.local', '{"full_name": "Ada Staff"}'),
  ('10000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('10000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000001', 'admin');
-- FR-ORG-3: only organisers (and admins) create pages. Non-organisers are tested in 094.
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000002', 'organiser');
insert into public.pages (id, handle, name, type, description, status, created_by, approved_at, logo_path) values
  ('20000000-0000-4000-8000-000000000001', 'bob_club', 'Bob Club', 'university_club', 'Approved page of bob.',
   'approved', '10000000-0000-4000-8000-000000000003', now(),
   'page-logos/10000000-0000-4000-8000-000000000003/50000000-0000-4000-8000-000000000001.webp');

-- user creates a page
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ insert into public.pages (handle, name, type, description)
                   values ('alice_hub', 'Alice Hub', 'community', 'Alice''s community page.') $$,
  'user creates a page');
select throws_ok($$ insert into public.pages (handle, name, type, description, status)
                    values ('alice_forged', 'Forged', 'community', 'Forged status.', 'approved') $$,
  '42501', null, 'user cannot set status on insert');
select throws_ok($$ insert into public.pages (handle, name, type, description, verified)
                    values ('alice_forged', 'Forged', 'community', 'Forged tick.', true) $$,
  '42501', null, 'user cannot set verified on insert');
select throws_ok($$ insert into public.pages (handle, name, type, description)
                    values ('techhub_team', 'Techhub Team', 'company', 'Impersonation.') $$,
  '22023', 'reserved_handle', 'reserved handles are refused');
select throws_ok($$ insert into public.pages (handle, name, type, description, links)
                    values ('alice_links', 'Alice Links', 'company', 'Bad link.', '{"website": "http://example.com"}') $$,
  '23514', null, 'page links must be https');
select is((select count(*) from public.my_pages() where status = 'pending')::int, 1,
  'the new page is pending and owned by the caller');
select lives_ok($$ insert into public.pages (handle, name, type, description)
                   values ('alice_two', 'Alice Two', 'community', 'Second page this week.') $$,
  'second page in a week');
select throws_ok($$ insert into public.pages (handle, name, type, description)
                    values ('alice_three', 'Alice Three', 'community', 'Third page this week.') $$,
  'P0001', 'rate_limited', 'the third page in a week fails (FR-PAGE-2)');
select throws_ok($$ insert into public.page_members (page_id, user_id, role)
                    values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'admin') $$,
  '42501', null, 'non-owner cannot insert directly into page_members');
update public.pages set name = 'Hijacked' where handle = 'bob_club';
reset role;
select is((select name from public.pages where handle = 'bob_club'), 'Bob Club', 'a non-owner cannot update a page');

select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select is((select count(*) from public.pages where handle like 'alice%')::int, 0, 'anon cannot see pending pages');
select is((select count(*) from public.pages where handle = 'bob_club')::int, 1, 'anon sees approved pages');
reset role;

-- owner edits
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ update public.pages set institution_id = (select id from public.institutions limit 1)
                    where handle = 'bob_club' $$,
  '42501', null, 'owner cannot set institution_id (FR-PAGE-3)');
select throws_ok($$ update public.pages set verified = true where handle = 'bob_club' $$,
  '42501', null, 'owner cannot set verified (FR-VER-1)');
select throws_ok($$ update public.page_members set role = 'owner' where page_id = '20000000-0000-4000-8000-000000000001' $$,
  '42501', null, 'owner cannot directly update page_members (FR-PAGE-7)');
update public.pages set description = 'A clearer description.' where handle = 'bob_club';
select is((select status from public.pages where handle = 'bob_club'), 'approved', 'a description edit stays approved');
-- FR-PAGE-3 (2026-12-17): identity edits on an approved page wait as a proposal; the page stays live.
update public.pages set logo_path = 'page-logos/10000000-0000-4000-8000-000000000003/50000000-0000-4000-8000-000000000002.webp',
                        handle = 'bob_society'
  where handle = 'bob_club';
select is((select status from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'approved',
  'a logo and handle change keeps the page approved and public');
select is((select handle from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'bob_club',
  'the live handle is unchanged until review');
select is((select proposed ->> 'handle' from public.page_review where page_id = '20000000-0000-4000-8000-000000000001'),
  'bob_society', 'the owner sees the proposed handle');
reset role;
select is((select count(*) from public.audit_log where target_id = '20000000-0000-4000-8000-000000000001'
           and action = 'page.edited_unreviewed')::int, 1, 'the unreviewed description edit is audited');

-- admin applies the proposal: the handle change adds a 301 (FR-SEO-7).
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.approve_page_edit('20000000-0000-4000-8000-000000000001') $$, 'admin approves the proposed edit');
reset role;
select is((select new_path from public.slug_redirects where old_path = '/p/bob_club'), '/p/bob_society',
  'a handle change of a public page adds a 301 (FR-SEO-7)');

-- admin
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.approve_page('20000000-0000-4000-8000-000000000001') $$,
  '42501', 'forbidden', 'a non-admin cannot approve a page');
select throws_ok($$ select public.set_verified('page', '20000000-0000-4000-8000-000000000001', true, 'trusted') $$,
  '42501', 'forbidden', 'a non-admin cannot verify');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.link_page_institution('20000000-0000-4000-8000-000000000001',
                     (select id from public.institutions where slug = 'university-of-moratuwa')) $$,
  'admin links an institution');
select throws_ok($$ select public.set_verified('page', '20000000-0000-4000-8000-000000000001', true, '') $$,
  '22023', 'reason_required', 'verifying needs a reason');
select lives_ok($$ select public.set_verified('page', '20000000-0000-4000-8000-000000000001', true, 'Known club') $$,
  'admin verifies the page');
select lives_ok($$ select public.reject_page((select id from public.pages where handle = 'alice_two'), 'Duplicate of alice_hub') $$,
  'admin rejects a page with a reason');
select is((select count(*) from public.admin_list_pages('pending') where (page).handle like 'alice%' and owner_handle is not null)::int, 1, 'admin lists pending pages with owners');
select lives_ok($$ insert into public.pages (handle, name, type, description)
                   values ('gdg_colombo', 'GDG Colombo', 'community', 'Created by an admin for the organisers.') $$,
  'admin creates an organiser page');
select is((select status from public.pages where handle = 'gdg_colombo'), 'approved', 'admin-created pages are approved (FR-PAGE-6)');
select lives_ok($$ select public.merge_page((select id from public.pages where handle = 'alice_hub'),
                                            (select id from public.pages where handle = 'gdg_colombo')) $$,
  'admin merges a page');
reset role;
select is((select verified from public.pages where handle = 'bob_society'), true, 'the page is verified');
select is((select count(*) from public.audit_log where target_id = '20000000-0000-4000-8000-000000000001'
           and action = 'page.verified' and reason = 'Known club')::int, 1, 'verification is audited with its reason');
select is((select institution_id is not null from public.pages where handle = 'bob_society'), true, 'institution is linked');
select is((select count(*) from public.pages where handle = 'alice_hub')::int, 0, 'the merged page is gone');
select is((select new_path from public.slug_redirects where old_path = '/p/alice_hub'), '/p/gdg_colombo',
  'the merged page redirects');

-- page_review: owner reads, others don't
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select is((select rejection_reason from public.page_review r join public.pages p on p.id = r.page_id
           where p.handle = 'alice_two'), 'Duplicate of alice_hub', 'the owner reads the rejection reason');
select is((select count(*) from public.page_review where page_id = '20000000-0000-4000-8000-000000000001')::int, 0,
  'another user cannot read page_review');
select is((select count(*) from public.page_members where page_id = '20000000-0000-4000-8000-000000000001')::int, 0,
  'page_members is not readable by non-members');
-- follows (T2)
select lives_ok($$ insert into public.page_follows (page_id) values ('20000000-0000-4000-8000-000000000001') $$,
  'user follows an approved page');
select throws_ok($$ insert into public.page_follows (page_id) values ((select id from public.pages where handle = 'alice_two')) $$,
  '42501', null, 'user cannot follow a page that is not approved');
select is((select followers from public.page_follower_counts(array['20000000-0000-4000-8000-000000000001'::uuid]))::int, 1,
  'follower counts are public');
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.page_follows)::int, 0, 'follow lists are private (FR-PAGE-9)');
select throws_ok($$ insert into public.page_members (page_id, user_id, role)
                    values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'owner') $$,
  '42501', null, 'page_members has no direct writes (FR-PAGE-7)');
reset role;

select * from finish();
rollback;
