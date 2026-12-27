-- Event social links (FR-SUB-1, FR-EVT-1, DR-6): https-only keyed CHECK, column grants, re-review
-- on change (FR-SUB-8, FR-VER-3) and admin revert (FR-ADM-11).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (as postgres: no JWT, so triggers trust the values) --------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('12000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('12000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}');
update public.profiles set verified = true where id = '12000000-0000-4000-8000-000000000002';

insert into public.pages (id, handle, name, type, description, status, created_by, approved_at) values
  ('22000000-0000-4000-8000-000000000001', 'bob_social_page', 'Bob Social Page', 'community', 'Bob''s page.',
   'approved', '12000000-0000-4000-8000-000000000003', now());
alter table public.events alter column host_page_id set default '22000000-0000-4000-8000-000000000001';

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, venue_name, city,
  registration_mode, social_links, status, submitted_by, created_by, approved_at) values
  ('32000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Bob Social Meetup',
   'An approved meetup owned by bob for social link tests.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'in_person', 'Hall A', 'colombo', 'none', '{}', 'approved',
   '12000000-0000-4000-8000-000000000003', '12000000-0000-4000-8000-000000000003', now()),
  ('32000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Alice Social Meetup',
   'An approved meetup owned by verified alice for social link tests.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'in_person', 'Hall B', 'colombo', 'none',
   '{"linkedin": "https://www.linkedin.com/company/alice"}', 'approved',
   '12000000-0000-4000-8000-000000000002', '12000000-0000-4000-8000-000000000002', now());

select col_not_null('public', 'events', 'social_links', 'social_links is never null');
select col_default_is('public', 'events', 'social_links', '{}'::jsonb, 'social_links defaults to {}');
select ok(has_column_privilege('anon', 'public.events', 'social_links', 'SELECT'),
  'anon can read social_links (public links)');
select ok(not has_column_privilege('anon', 'public.events', 'social_links', 'UPDATE'),
  'anon cannot update social_links');
select ok(has_column_privilege('authenticated', 'public.events', 'social_links', 'UPDATE'),
  'authenticated can update social_links (RLS and the trigger decide which rows)');

-- As bob (unverified) ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "12000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
    social_links)
  values ('meetups', '{web}', 'Bob Social Submit', 'A new meetup with social media links.',
    now() + interval '3 days', now() + interval '3 days 2 hours', 'online', 'none',
    '{"facebook": "https://facebook.com/bobmeetup", "instagram": "https://instagram.com/bobmeetup"}') $$,
  'user can submit an event with https social links');
select is((select social_links ->> 'instagram' from public.events where title = 'Bob Social Submit'),
  'https://instagram.com/bobmeetup', 'social links are stored');

select throws_ok($$
  update public.events set social_links = '{"facebook": "http://facebook.com/bob"}'
  where id = '32000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'an http:// social link fails the CHECK');
select throws_ok($$
  update public.events set social_links = '{"x": "javascript:alert(1)"}'
  where id = '32000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'a javascript: social link fails the CHECK');
select throws_ok($$
  update public.events set social_links = '{"tiktok": "https://tiktok.com/@bob"}'
  where id = '32000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'an unknown key fails the CHECK');
select throws_ok($$
  update public.events set social_links = '["https://facebook.com/bob"]'
  where id = '32000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'a non-object fails the CHECK');
select throws_ok(format($$
  update public.events set social_links = jsonb_build_object('youtube', %L)
  where id = '32000000-0000-4000-8000-000000000001' $$,
  'https://youtube.com/' || repeat('a', 300)),
  '23514', null, 'a social link over 300 characters fails the CHECK');

select lives_ok($$
  update public.events set social_links = '{"github": "https://github.com/bobmeetup"}'
  where id = '32000000-0000-4000-8000-000000000001' $$,
  'owner can add a social link');
select is((select status from public.events where id = '32000000-0000-4000-8000-000000000001'), 'pending',
  'adding a social link to an approved event sends it back to review (FR-SUB-8)');

-- The event's own website (FR-SUB-15) is one more key of the same column.
select throws_ok($$
  update public.events set social_links = '{"website": "http://bobmeetup.lk"}'
  where id = '32000000-0000-4000-8000-000000000001' $$,
  '23514', null, 'an http:// website fails the CHECK');
select throws_ok(format($$
  update public.events set social_links = jsonb_build_object('website', %L)
  where id = '32000000-0000-4000-8000-000000000001' $$,
  'https://bobmeetup.lk/' || repeat('a', 300)),
  '23514', null, 'a website over 300 characters fails the CHECK');

-- As alice (verified) ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "12000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);

select lives_ok($$
  update public.events set social_links = '{"linkedin": "https://www.linkedin.com/company/alice2"}'
  where id = '32000000-0000-4000-8000-000000000002' $$,
  'verified owner can change a social link');
select is((select status from public.events where id = '32000000-0000-4000-8000-000000000002'), 'pending',
  'changing a social link re-reviews even a verified owner''s event (FR-VER-3)');

reset role;
select set_config('request.jwt.claims', '', true);
update public.events set status = 'approved' where id = '32000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claims', '{"sub": "12000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);
set local role authenticated;
select lives_ok($$
  update public.events set social_links = social_links || '{"website": "https://alice.lk"}'
  where id = '32000000-0000-4000-8000-000000000002' $$,
  'verified owner can add the event website');
select is((select status from public.events where id = '32000000-0000-4000-8000-000000000002'), 'pending',
  'adding a website re-reviews even a verified owner''s event (FR-VER-3)');

-- Admin revert (FR-ADM-11) restores the previous links ------------------------------------------
reset role;
select set_config('request.jwt.claims', '', true);
update public.events set status = 'approved' where id = '32000000-0000-4000-8000-000000000002';
insert into public.audit_log (actor_id, action, target_table, target_id, before)
values (null, 'event.edited_unreviewed', 'events', '32000000-0000-4000-8000-000000000002',
  '{"social_links": {"linkedin": "https://www.linkedin.com/company/alice"}}');
insert into public.user_roles (user_id, role) values ('12000000-0000-4000-8000-000000000003', 'admin');
select set_config('request.jwt.claims', '{"sub": "12000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok(format($$ select public.revert_event_edit(%s) $$,
  (select max(id) from public.audit_log where target_id = '32000000-0000-4000-8000-000000000002')),
  'admin can revert a social link edit');
reset role;
select is((select social_links ->> 'linkedin' from public.events where id = '32000000-0000-4000-8000-000000000002'),
  'https://www.linkedin.com/company/alice', 'revert restores the previous social links');

select * from finish();
rollback;
