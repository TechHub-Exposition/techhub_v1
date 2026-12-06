-- Account deletion (FR-LEGAL-3) and orphaned cover listing (NFR-COST-3).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('20000000-0000-4000-8000-000000000001', 'alice@test.local', '{"full_name": "Alice"}'),
  ('20000000-0000-4000-8000-000000000002', 'bob@test.local', '{"full_name": "Bob"}'),
  ('20000000-0000-4000-8000-000000000003', 'carol@test.local', '{"full_name": "Carol"}'),
  ('20000000-0000-4000-8000-000000000004', 'dave@test.local', '{"full_name": "Dave"}'),
  ('20000000-0000-4000-8000-000000000005', 'erin@test.local', '{"full_name": "Erin"}'),
  ('20000000-0000-4000-8000-000000000006', 'frank@test.local', '{"full_name": "Frank"}');
update public.profile_private set city = 'colombo', interests = array['web']
  where user_id = '20000000-0000-4000-8000-000000000001';
insert into public.user_roles (user_id, role) values ('20000000-0000-4000-8000-000000000005', 'admin');
-- Reacting needs age_confirmed_at set (FR-RX age gate, 20261207000000_reaction_age_gate.sql).
update public.profiles set age_confirmed_at = now() where id = '20000000-0000-4000-8000-000000000002';

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, created_by, approved_by, approved_at) values
  ('40000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Alice''s Event', 'An approved event submitted by Alice.',
   now() + interval '10 days', now() + interval '10 days 2 hours', 'online', 'none', 'approved',
   '20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001',
   '20000000-0000-4000-8000-000000000001', now());

-- Alice comments on her own event, Bob replies.
select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
insert into public.comments (event_id, body) values ('40000000-0000-4000-8000-000000000001', 'Looking forward to this!');
reset role;
select set_config('test.c1', (select id::text from public.comments where body = 'Looking forward to this!'), true);

select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
insert into public.reactions (event_id, kind) values ('40000000-0000-4000-8000-000000000001', 'going');
insert into public.institution_requests (name) values ('A New Institute');
reset role;
select set_config('request.jwt.claims', '', true);

-- Carol owns a page: her deletion must be blocked until she transfers it (FR-PAGE-4).
insert into public.pages (handle, name, type, description, status, owner_id, created_by)
values ('carols_page', 'Carol''s Page', 'community', 'A test page owned by Carol.', 'approved',
  '20000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003');

-- Dave creates a page but an admin later transfers ownership away from him (FR-PAGE-4 flow);
-- he should still be able to delete his account once he's no longer the owner.
insert into public.pages (handle, name, type, description, status, owner_id, created_by)
values ('daves_page', 'Dave''s Page', 'community', 'A test page created by Dave.', 'approved',
  '20000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000004');
insert into public.page_members (page_id, user_id, role) values
  ((select id from public.pages where handle = 'daves_page'), '20000000-0000-4000-8000-000000000004', 'owner');
insert into public.page_follows (user_id, page_id) values
  ('20000000-0000-4000-8000-000000000004', (select id from public.pages where handle = 'daves_page'));
select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
set local role authenticated;
select public.admin_transfer('page', (select id from public.pages where handle = 'daves_page'),
  '20000000-0000-4000-8000-000000000003', 'test: moving Dave''s page to Carol');
reset role;
select set_config('request.jwt.claims', '', true);

-- Frank authored an approved article.
insert into public.articles (slug, title, body_md, author_id, status, published_at) values
  ('franks-article', 'Frank''s Article', 'Some body text that is long enough.',
   '20000000-0000-4000-8000-000000000006', 'approved', now());

-- ------------------------------------------------------------------------------------------------
-- delete_my_account (FR-LEGAL-3)
-- ------------------------------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role": "anon"}', true);
set local role anon;
select throws_ok($$ select public.delete_my_account() $$, '42501', null, 'anon cannot delete an account');
reset role;

select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;
select throws_ok($$ select public.delete_my_account() $$, 'P0001', 'owns_page',
  'a page owner cannot delete their account until they transfer ownership');
reset role;

select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.delete_my_account() $$, 'Bob deletes his own account');
reset role;

select is((select count(*) from public.profiles where id = '20000000-0000-4000-8000-000000000002')::int, 0,
  'the profile is gone');
select is((select count(*) from auth.users where id = '20000000-0000-4000-8000-000000000002')::int, 0,
  'the auth.users row is gone');
select is((select count(*) from public.reactions where user_id = '20000000-0000-4000-8000-000000000002')::int, 0,
  'reactions are removed');
select is((select count(*) from public.institution_requests where user_id = '20000000-0000-4000-8000-000000000002')::int, 0,
  'institution requests are removed');
select is((select count(*) from public.audit_log where action = 'account.deleted'
           and target_id = '20000000-0000-4000-8000-000000000002')::int, 1, 'the deletion is audited (FR-ADM-8)');
select is_empty(
  $$ select 1 from public.audit_log where action = 'account.deleted'
     and target_id = '20000000-0000-4000-8000-000000000002' and before is not null $$,
  'the audit row does not keep the deleted handle (FR-LEGAL-3 / PDPA)');

select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000001", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.delete_my_account() $$, 'Alice deletes her own account too, even though she submitted an event');
reset role;

select is((select submitted_by from public.events where id = '40000000-0000-4000-8000-000000000001'), null,
  'the event she submitted is anonymised, not removed (FR-LEGAL-3)');
select is((select created_by from public.events where id = '40000000-0000-4000-8000-000000000001'), null,
  'created_by is anonymised too, now that the FK action is allowed through (bugfix)');
select is((select count(*) from public.events where id = '40000000-0000-4000-8000-000000000001')::int, 1,
  'the event itself still exists');
select is((select count(*) from public.profile_private where user_id = '20000000-0000-4000-8000-000000000001')::int, 0,
  'private profile fields (city, interests) are removed');

select is((select author_deleted from public.list_comments('40000000-0000-4000-8000-000000000001')
           where id = current_setting('test.c1')::uuid),
  true, 'a comment by a deleted account is flagged author_deleted (FR-LEGAL-3 acceptance)');
select is((select author_display_name from public.list_comments('40000000-0000-4000-8000-000000000001')
           where id = current_setting('test.c1')::uuid),
  null, 'no hardcoded label from SQL (UI-4): the app renders one from author_deleted');
select is((select deleted from public.list_comments('40000000-0000-4000-8000-000000000001')
           where id = current_setting('test.c1')::uuid),
  false, 'the comment itself is not deleted, only anonymised');
select is((select author_handle from public.list_comments('40000000-0000-4000-8000-000000000001')
           where id = current_setting('test.c1')::uuid),
  null, 'no handle is attributed to a deleted account');

-- Dave: created a page, but an admin moved ownership to Carol first, so he's not blocked by
-- owns_page, and the pages_before_update bugfix lets created_by anonymise rather than 23503.
select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000004", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.delete_my_account() $$,
  'a page creator who no longer owns the page can delete their account');
reset role;

select is((select created_by from public.pages where handle = 'daves_page'), null,
  'the page he created is anonymised, not removed (bugfix: pages_before_update)');
select is((select count(*) from public.page_members where user_id = '20000000-0000-4000-8000-000000000004')::int, 0,
  'his page_members row is removed (cascades via profiles)');
select is((select count(*) from public.page_follows where user_id = '20000000-0000-4000-8000-000000000004')::int, 0,
  'his page_follows row is removed (cascades via profiles)');

-- Frank authored an approved article; deleting shouldn't un-approve it (bugfix: articles_before
-- must not treat the FK's author_id nulling as a non-admin content change).
select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000006", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.delete_my_account() $$, 'an article author can delete their account');
reset role;

select is((select author_id from public.articles where slug = 'franks-article'), null,
  'the article is anonymised, not removed (bugfix: articles_before)');
select is((select status from public.articles where slug = 'franks-article'), 'approved',
  'the article stays approved: the FK''s author_id nulling is not treated as a content change');

-- Erin is an admin deleting her own account: user_roles cascades, and it's still audited.
select set_config('request.jwt.claims', '{"sub": "20000000-0000-4000-8000-000000000005", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$ select public.delete_my_account() $$, 'an admin can delete their own account');
reset role;
select set_config('request.jwt.claims', '', true);

select is((select count(*) from public.user_roles where user_id = '20000000-0000-4000-8000-000000000005')::int, 0,
  'her admin role row is removed (cascades via auth.users)');
select is((select count(*) from public.audit_log where action = 'account.deleted'
           and target_id = '20000000-0000-4000-8000-000000000005')::int, 1,
  'an admin''s own deletion is audited too');

-- ------------------------------------------------------------------------------------------------
-- Defense in depth: created_by/author_id stay pinned to the old value for any other null update,
-- while the referenced profile still exists (these columns aren't grantable to begin with, but
-- the trigger guard is the thing actually enforcing it).
-- ------------------------------------------------------------------------------------------------
insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, registration_mode, status,
  submitted_by, created_by) values
  ('40000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Carol''s Event', 'An event owned by Carol, still around.',
   now() + interval '11 days', now() + interval '11 days 2 hours', 'online', 'none', 'pending',
   '20000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003');
update public.events set created_by = null where id = '40000000-0000-4000-8000-000000000002';
select is((select created_by from public.events where id = '40000000-0000-4000-8000-000000000002'),
  '20000000-0000-4000-8000-000000000003',
  'a null update to created_by is re-pinned while the referenced profile still exists (events)');

update public.pages set created_by = null where handle = 'carols_page';
select is((select created_by from public.pages where handle = 'carols_page'),
  '20000000-0000-4000-8000-000000000003',
  'a null update to created_by is re-pinned while the referenced profile still exists (pages)');

-- ------------------------------------------------------------------------------------------------
-- list_orphaned_covers (NFR-COST-3): lists candidates only. Actually freeing the file is the
-- Storage API's job (scripts/cleanup-orphaned-covers.ts), not testable at the SQL layer.
-- ------------------------------------------------------------------------------------------------
-- storage.objects.name is the bare `<uid>/<uuid>.ext` Storage RLS keys off (see issue #9's
-- event-covers upload policy); app path columns store the full `<bucket_id>/<uid>/<uuid>.ext`.
insert into storage.buckets (id, name) values ('event-covers', 'event-covers') on conflict (id) do nothing;
insert into storage.objects (bucket_id, name, created_at) values
  ('event-covers', 'aaaaaaaa-0000-4000-8000-000000000001/bbbbbbbb-0000-4000-8000-000000000001.webp',
   now() - interval '3 days'),   -- orphaned and old enough: should be listed
  ('event-covers', 'aaaaaaaa-0000-4000-8000-000000000002/bbbbbbbb-0000-4000-8000-000000000002.webp',
   now() - interval '1 hour'),   -- orphaned but too recent: not listed
  ('event-covers', 'aaaaaaaa-0000-4000-8000-000000000003/bbbbbbbb-0000-4000-8000-000000000003.webp',
   now() - interval '3 days'),   -- old, but referenced by an event: not listed
  ('event-covers', 'aaaaaaaa-0000-4000-8000-000000000004/bbbbbbbb-0000-4000-8000-000000000004.webp',
   now() - interval '3 days'),   -- old, but referenced by an article: not listed
  ('event-covers', 'aaaaaaaa-0000-4000-8000-000000000005/bbbbbbbb-0000-4000-8000-000000000005.webp',
   now() - interval '3 days'),   -- old, but a page's logo: not listed
  ('event-covers', 'aaaaaaaa-0000-4000-8000-000000000006/bbbbbbbb-0000-4000-8000-000000000006.webp',
   now() - interval '3 days');   -- old, but referenced from event_review.previous_snapshot: not listed
update public.events set cover_path =
  'event-covers/aaaaaaaa-0000-4000-8000-000000000003/bbbbbbbb-0000-4000-8000-000000000003.webp'
  where id = '40000000-0000-4000-8000-000000000001';
update public.articles set cover_path =
  'event-covers/aaaaaaaa-0000-4000-8000-000000000004/bbbbbbbb-0000-4000-8000-000000000004.webp'
  where slug = 'franks-article';
update public.pages set logo_path =
  'event-covers/aaaaaaaa-0000-4000-8000-000000000005/bbbbbbbb-0000-4000-8000-000000000005.webp'
  where handle = 'carols_page';
insert into public.event_review (event_id, previous_snapshot) values (
  '40000000-0000-4000-8000-000000000002',
  jsonb_build_object('cover_path', 'event-covers/aaaaaaaa-0000-4000-8000-000000000006/bbbbbbbb-0000-4000-8000-000000000006.webp'))
on conflict (event_id) do update set previous_snapshot = excluded.previous_snapshot;

select is((select count(*) from private.list_orphaned_covers())::int, 1,
  'exactly one orphaned, stale cover is listed');
select is((select name from private.list_orphaned_covers()),
  'aaaaaaaa-0000-4000-8000-000000000001/bbbbbbbb-0000-4000-8000-000000000001.webp',
  'the listed cover is the one that is actually orphaned and old enough');

select is((select bucket_total from private.list_orphaned_covers())::int, 6,
  'list_orphaned_covers reports the bucket size the script''s safety cap needs');

-- ------------------------------------------------------------------------------------------------
-- storage_cleanup role: the weekly job's own credential. It may call exactly the two cleanup
-- functions and read or write nothing else. Checked with has_*_privilege: pgTAP itself isn't
-- callable as that role.
-- ------------------------------------------------------------------------------------------------
select ok(has_function_privilege('storage_cleanup', 'private.list_orphaned_covers(interval)', 'execute'),
  'storage_cleanup can list orphaned covers');
select ok(has_function_privilege('storage_cleanup', 'private.log_orphaned_cover_deleted(text, text)', 'execute'),
  'storage_cleanup can log a cover deletion');
select ok(not has_table_privilege('storage_cleanup', 'storage.objects', 'select'),
  'storage_cleanup cannot read storage.objects directly (the script gets bucket_total from the function)');
select ok(not has_table_privilege('storage_cleanup', 'public.events', 'select'),
  'storage_cleanup cannot read app tables');
select ok(not has_table_privilege('storage_cleanup', 'public.audit_log', 'select'),
  'storage_cleanup cannot read the audit log');
select ok(not has_function_privilege('storage_cleanup', 'private.audit(text, text, text, jsonb, jsonb, text)', 'execute'),
  'storage_cleanup cannot write arbitrary audit rows');
select ok(not has_function_privilege('storage_cleanup', 'public.delete_my_account()', 'execute'),
  'storage_cleanup cannot call app RPCs');
select private.log_orphaned_cover_deleted('event-covers', 'x/y.webp');
select is((select count(*) from public.audit_log
           where action = 'storage.orphaned_cover_deleted' and target_id = 'x/y.webp')::int, 1,
  'the wrapper writes the fixed action only');

select * from finish();
rollback;
