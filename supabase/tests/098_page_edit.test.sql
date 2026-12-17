-- FR-PAGE-3, FR-PAGE-4: owners edit their page from /me/pages/[handle]/edit. The edit form relies on
-- these rules: banner changes and removals publish straight away, a logo change sends an approved
-- page back to review, and page admins and other users cannot update the page.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('10000000-0000-4000-8000-000000000002', 'owner@test.local', '{"full_name": "Owner"}'),
  ('10000000-0000-4000-8000-000000000003', 'padmin@test.local', '{"full_name": "Page Admin"}'),
  ('10000000-0000-4000-8000-000000000004', 'other@test.local', '{"full_name": "Other"}'),
  ('10000000-0000-4000-8000-000000000005', 'admin@test.local', '{"full_name": "Admin"}');
insert into public.user_roles (user_id, role) values ('10000000-0000-4000-8000-000000000005', 'admin');

insert into public.pages (id, handle, name, type, description, status, created_by, approved_at, logo_path) values
  ('20000000-0000-4000-8000-000000000001', 'edit_club', 'Edit Club', 'university_club', 'Club for edit tests.',
   'approved', '10000000-0000-4000-8000-000000000002', now(),
   'page-logos/10000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000001.webp');
insert into public.page_members (page_id, user_id, role) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'admin');

-- Owner: banner add and remove, description and city publish without review.
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;

update public.pages set banner_path = 'page-logos/10000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000002.webp',
                        description = 'New description.'
  where id = '20000000-0000-4000-8000-000000000001';
select is((select status from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'approved',
  'owner adds a cover image and description; the page stays approved');
update public.pages set banner_path = null where id = '20000000-0000-4000-8000-000000000001';
select is((select banner_path from public.pages where id = '20000000-0000-4000-8000-000000000001'), null,
  'owner removes the cover image');
select is((select status from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'approved',
  'removing the cover image does not send the page to review');
reset role;

-- Page admin and an unrelated user: the update matches no rows (RLS pages_update).
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set description = 'Admin edit.' where id = '20000000-0000-4000-8000-000000000001';
reset role;
select is((select description from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'New description.',
  'page admin cannot edit the page itself (FR-PAGE-7)');

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set description = 'Other edit.' where id = '20000000-0000-4000-8000-000000000001';
reset role;
select is((select description from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'New description.',
  'another user cannot edit the page');

-- Owner replaces the logo and renames: the page stays live, the change waits as a proposal (FR-PAGE-3).
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set logo_path = 'page-logos/10000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000003.webp',
                        name = 'Edit Club Renamed'
  where id = '20000000-0000-4000-8000-000000000001';
select is((select status || ' ' || name from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'approved Edit Club',
  'a logo and name change keeps the page approved with its live name');
select is((select proposed from public.page_review where page_id = '20000000-0000-4000-8000-000000000001'),
  '{"name": "Edit Club Renamed", "logo_path": "page-logos/10000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000003.webp"}'::jsonb,
  'the proposal holds only the changed identity fields');
select throws_ok($$ update public.pages set links = '{"website": "http://insecure.example"}' where id = '20000000-0000-4000-8000-000000000001' $$,
  '23514', 'invalid_page_edit', 'an invalid proposal is refused when it is made');
select throws_ok($$ select public.approve_page_edit('20000000-0000-4000-8000-000000000001') $$,
  '42501', 'forbidden', 'an owner cannot approve their own proposal');
reset role;

-- Anon still sees the live version.
set local role anon;
select is((select name from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'Edit Club',
  'visitors see the live page while the edit waits');
reset role;

-- Admin rejects with a reason, the owner proposes again, the admin approves.
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.reject_page_edit('20000000-0000-4000-8000-000000000001', '') $$,
  '22023', 'reason_required', 'rejecting a proposal needs a reason');
select lives_ok($$ select public.reject_page_edit('20000000-0000-4000-8000-000000000001', 'Logo is blurry') $$,
  'admin rejects the proposal');
reset role;
select is((select proposal_rejection_reason from public.page_review where page_id = '20000000-0000-4000-8000-000000000001'),
  'Logo is blurry', 'the owner can read why');
select is((select proposed from public.page_review where page_id = '20000000-0000-4000-8000-000000000001'), null,
  'the rejected proposal is cleared');

select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set name = 'Edit Club Renamed' where id = '20000000-0000-4000-8000-000000000001';
reset role;
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
set local role authenticated;
select is((select count(*) from public.admin_list_pages('edits'))::int, 1, 'admin lists pages with proposed edits');
select lives_ok($$ select public.approve_page_edit('20000000-0000-4000-8000-000000000001') $$, 'admin approves the proposal');
select throws_ok($$ select public.approve_page_edit('20000000-0000-4000-8000-000000000001') $$,
  'P0001', 'no_proposal', 'nothing left to approve');
reset role;
select is((select status || ' ' || name from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'approved Edit Club Renamed',
  'the approved proposal is live');
select is((select count(*) from public.audit_log where target_id = '20000000-0000-4000-8000-000000000001'
           and action in ('page.edit_proposed', 'page.edit_rejected', 'page.edit_approved'))::int, 4,
  'proposals and decisions are audited');

-- Saving the live values back withdraws a proposal.
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set type = 'community' where id = '20000000-0000-4000-8000-000000000001';
update public.pages set type = 'university_club' where id = '20000000-0000-4000-8000-000000000001';
reset role;
select is((select proposed from public.page_review where page_id = '20000000-0000-4000-8000-000000000001'), null,
  'saving the live values withdraws the proposal');

-- Techhub admin edits the logo of an approved page directly.
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set logo_path = 'page-logos/10000000-0000-4000-8000-000000000005/50000000-0000-4000-8000-000000000004.webp',
                        banner_path = 'page-logos/10000000-0000-4000-8000-000000000005/50000000-0000-4000-8000-000000000005.webp'
  where id = '20000000-0000-4000-8000-000000000001';
reset role;
select is((select status from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'approved',
  'a Techhub admin''s image edits publish without review');
select is((select logo_path from public.pages where id = '20000000-0000-4000-8000-000000000001'),
  'page-logos/10000000-0000-4000-8000-000000000005/50000000-0000-4000-8000-000000000004.webp', 'and go live at once');

-- FR-PAGE-7 on create: the creator adds admins while the page is still pending review.
update public.pages set status = 'pending' where id = '20000000-0000-4000-8000-000000000001';
update public.profiles set handle = 'other_pe' where id = '10000000-0000-4000-8000-000000000004';
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.add_page_member('20000000-0000-4000-8000-000000000001', '@other_pe', 'admin') $$,
  'owner adds an admin to a pending page');
reset role;
select is((select role from public.page_members where page_id = '20000000-0000-4000-8000-000000000001'
           and user_id = '10000000-0000-4000-8000-000000000004'), 'admin', 'the added user is a page admin');

select * from finish();
rollback;
