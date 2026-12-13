-- Event photo album link (FR-SUB-1, FR-EVT-1, DR-6): https-only CHECK, column grants, and
-- re-review on change (FR-SUB-8, FR-VER-3).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (as postgres: no JWT, so triggers trust the values) --------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('11000000-0000-4000-8000-000000000002', 'alice@test.local', '{"full_name": "Alice"}'),
  ('11000000-0000-4000-8000-000000000003', 'bob@test.local', '{"full_name": "Bob"}');
update public.profiles set verified = true where id = '11000000-0000-4000-8000-000000000002';

insert into public.events (id, type, topics, title, summary, starts_at, ends_at, mode, venue_name, city,
  registration_mode, photo_album_url, status, submitted_by, created_by, approved_at) values
  ('31000000-0000-4000-8000-000000000001', 'meetups', '{web}', 'Bob Album Meetup',
   'An approved meetup owned by bob for album tests.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'in_person', 'Hall A', 'colombo', 'none', null, 'approved',
   '11000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000003', now()),
  ('31000000-0000-4000-8000-000000000002', 'meetups', '{web}', 'Alice Album Meetup',
   'An approved meetup owned by verified alice for album tests.', now() + interval '10 days',
   now() + interval '10 days 2 hours', 'in_person', 'Hall B', 'colombo', 'none',
   'https://flickr.com/photos/alice/albums/1', 'approved',
   '11000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000002', now()),
  ('31000000-0000-4000-8000-000000000003', 'meetups', '{web}', 'Alice Second Meetup',
   'A second approved meetup owned by verified alice.', now() + interval '11 days',
   now() + interval '11 days 2 hours', 'in_person', 'Hall C', 'colombo', 'none', null, 'approved',
   '11000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000002', now());

select col_is_null('public', 'events', 'photo_album_url', 'photo_album_url is optional');
select ok(has_column_privilege('anon', 'public.events', 'photo_album_url', 'SELECT'),
  'anon can read photo_album_url (public link)');
select ok(not has_column_privilege('anon', 'public.events', 'photo_album_url', 'UPDATE'),
  'anon cannot update photo_album_url');

-- FR-ORG-3: users submit only under a page they manage; bob's inserts default to his page.
insert into public.pages (id, handle, name, type, description, status, created_by, approved_at) values
  ('21000000-0000-4000-8000-000000000001', 'bob_album_page', 'Bob Album Page', 'community', 'Bob''s page.',
   'approved', '11000000-0000-4000-8000-000000000003', now());
alter table public.events alter column host_page_id set default '21000000-0000-4000-8000-000000000001';

-- As bob (unverified) ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "11000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
set local role authenticated;

select lives_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
    photo_album_url)
  values ('meetups', '{web}', 'Bob Album Submit', 'A new meetup with a link to past photos.',
    now() + interval '3 days', now() + interval '3 days 2 hours', 'online', 'none',
    'https://photos.app.goo.gl/abc123') $$,
  'user can submit an event with an https album link');
select is((select photo_album_url from public.events where title = 'Bob Album Submit'),
  'https://photos.app.goo.gl/abc123', 'album link is stored');

select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
    photo_album_url)
  values ('meetups', '{web}', 'Bob Album Http', 'A meetup whose album link is plain http.',
    now() + interval '3 days', now() + interval '3 days 2 hours', 'online', 'none',
    'http://example.com/album') $$,
  '23514', null, 'http:// album link fails the CHECK');
select throws_ok($$
  insert into public.events (type, topics, title, summary, starts_at, ends_at, mode, registration_mode,
    photo_album_url)
  values ('meetups', '{web}', 'Bob Album Script', 'A meetup whose album link is a script.',
    now() + interval '3 days', now() + interval '3 days 2 hours', 'online', 'none',
    'javascript:alert(1)') $$,
  '23514', null, 'javascript: album link fails the CHECK');
select throws_ok(format($$
  update public.events set photo_album_url = %L where id = '31000000-0000-4000-8000-000000000001' $$,
  'https://example.com/' || repeat('a', 500)),
  '23514', null, 'an album link over 500 characters fails the CHECK');

select lives_ok($$
  update public.events set photo_album_url = 'https://www.facebook.com/media/set/?set=a.1'
  where id = '31000000-0000-4000-8000-000000000001' $$,
  'owner can add an album link');
select is((select status from public.events where id = '31000000-0000-4000-8000-000000000001'), 'pending',
  'adding an album link to an approved event sends it back to review (FR-SUB-8)');

-- As alice (verified) ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub": "11000000-0000-4000-8000-000000000002", "role": "authenticated"}', true);

select lives_ok($$
  update public.events set photo_album_url = 'https://flickr.com/photos/alice/albums/2'
  where id = '31000000-0000-4000-8000-000000000002' $$,
  'verified owner can change the album link');
select is((select status from public.events where id = '31000000-0000-4000-8000-000000000002'), 'pending',
  'changing the album link re-reviews even a verified owner''s event (FR-VER-3)');

select lives_ok($$
  update public.events set capacity = 50 where id = '31000000-0000-4000-8000-000000000003' $$,
  'verified owner can make a non-link edit');
select is((select status from public.events where id = '31000000-0000-4000-8000-000000000003'), 'approved',
  'a non-link edit with no album change stays approved');

select * from finish();
rollback;
