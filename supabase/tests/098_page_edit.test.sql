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

-- Owner replaces the logo: the page goes back to review (FR-PAGE-3).
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set logo_path = 'page-logos/10000000-0000-4000-8000-000000000002/50000000-0000-4000-8000-000000000003.webp'
  where id = '20000000-0000-4000-8000-000000000001';
reset role;
select is((select status from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'pending',
  'replacing the logo of an approved page sends it back to review');

-- Techhub admin edits the logo of an approved page without sending it to review.
update public.pages set status = 'approved' where id = '20000000-0000-4000-8000-000000000001';
select set_config('request.jwt.claims', '{"sub": "10000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
set local role authenticated;
update public.pages set logo_path = 'page-logos/10000000-0000-4000-8000-000000000005/50000000-0000-4000-8000-000000000004.webp',
                        banner_path = 'page-logos/10000000-0000-4000-8000-000000000005/50000000-0000-4000-8000-000000000005.webp'
  where id = '20000000-0000-4000-8000-000000000001';
reset role;
select is((select status from public.pages where id = '20000000-0000-4000-8000-000000000001'), 'approved',
  'a Techhub admin''s image edits publish without review');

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
