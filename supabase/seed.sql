-- Local/dev seed data (FR-SEED-4). Never run against prod. Loaded by `make db-reset`.
-- Reference data (types, topics, cities, institutions) comes from the migrations.
-- Synthetic users: sign-in won't work for them; they exist to give the UI realistic rows.
-- Times are relative to now() so "upcoming" stays upcoming.

insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data,
                        email_confirmed_at, created_at, updated_at)
values
  ('00000000-0000-4000-a000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'seed-admin@example.com', '{"full_name": "Seed Admin Person"}', '{"provider": "google"}',
   now(), now(), now()),
  ('00000000-0000-4000-a000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'seed-organiser@example.com', '{"full_name": "Nimali Perera"}', '{"provider": "google"}',
   now(), now(), now()),
  ('00000000-0000-4000-a000-000000000003', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'seed-student@example.com', '{"full_name": "Kasun Silva"}', '{"provider": "linkedin_oidc"}',
   now(), now(), now());

-- handle_new_user picked handles from the names; pin them for predictable URLs.
update public.profiles set handle = 'seed_staff' where id = '00000000-0000-4000-a000-000000000001';
update public.profiles set handle = 'nimali', verified = true, role = 'organiser'
  where id = '00000000-0000-4000-a000-000000000002';
update public.profiles set handle = 'kasun', role = 'student' where id = '00000000-0000-4000-a000-000000000003';
insert into public.user_roles (user_id, role) values ('00000000-0000-4000-a000-000000000001', 'admin');

insert into public.pages (id, handle, name, type, description, city, status, owner_id, verified,
                          created_by, approved_at, institution_id, links)
values
  ('00000000-0000-4000-b000-000000000001', 'colombo_devs', 'Colombo Developers', 'community',
   'A monthly meetup for software developers in Colombo.', 'colombo', 'approved',
   '00000000-0000-4000-a000-000000000002', true, '00000000-0000-4000-a000-000000000002', now(), null,
   '{"website": "https://example.com/colombo-devs"}'),
  ('00000000-0000-4000-b000-000000000002', 'uom_cs_club', 'UoM Computer Society', 'university_club',
   'Student computing society.', 'moratuwa', 'approved',
   '00000000-0000-4000-a000-000000000003', false, '00000000-0000-4000-a000-000000000003', now(),
   (select id from public.institutions where slug = 'university-of-moratuwa'), '{}'),
  ('00000000-0000-4000-b000-000000000003', 'pending_page', 'Pending Page', 'company',
   'Waiting for admin review.', 'kandy', 'pending',
   '00000000-0000-4000-a000-000000000003', false, '00000000-0000-4000-a000-000000000003', null, null, '{}');

insert into public.events (id, slug, type, subtype, topics, title, summary, description_md, starts_at, ends_at,
  mode, venue_name, address, city, online_url, registration_mode, registration_url, price_lkr, capacity, tags,
  details, host_page_id, host_institution_id, status, auto_approved, cancelled_at, submitted_by, created_by,
  approved_by, approved_at)
values
  ('00000000-0000-4000-c000-000000000001', null, 'meetups', 'community-meetup', array['web', 'cloud-devops'],
   'Colombo Devs Monthly Meetup', 'Talks on web performance and serverless, plus networking over tea.',
   'Two talks and open networking. Details at https://example.com/colombo-devs.',
   now() + interval '7 days', now() + interval '7 days 3 hours', 'in_person', 'Hatch Works', 'Colombo 01',
   'colombo', null, 'url', 'https://example.com/register/meetup', 0, 120, array['javascript', 'serverless'],
   '{}', '00000000-0000-4000-b000-000000000001', null, 'approved', true, null,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002', null, now()),
  ('00000000-0000-4000-c000-000000000002', null, 'hackathons', 'ctf', array['security'],
   'Island CTF Qualifier', 'An online jeopardy-style CTF for university teams across Sri Lanka.',
   null, now() + interval '14 days', now() + interval '15 days', 'online', null, null, null,
   'https://example.com/ctf/play', 'url', 'https://example.com/ctf/register', null, null, array['ctf'],
   '{"team_size_min": 2, "team_size_max": 4, "ctf_format": "jeopardy", "platform_url": "https://example.com/ctf/play"}',
   '00000000-0000-4000-b000-000000000002',
   (select id from public.institutions where slug = 'university-of-moratuwa'), 'approved', false, null,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000003', null, 'workshops', 'hands-on', array['ai-ml', 'data'],
   'Intro to LLM Apps Workshop', 'A hands-on afternoon building a small retrieval app with open models.',
   null, now() + interval '10 days', now() + interval '10 days 4 hours', 'hybrid', 'SLIIT Malabe', null,
   'malabe', 'https://example.com/stream', 'url', 'https://example.com/register/llm', 2500, 40,
   array['llm', 'python'], '{"level": "beginner", "what_to_bring": "A laptop"}', null,
   (select id from public.institutions where slug = 'sliit'), 'approved', false, null,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000004', null, 'conferences', 'developer', array['software-engineering'],
   'Pending Developer Summit', 'A submitted conference that is waiting in the admin queue for review.',
   null, now() + interval '30 days', now() + interval '31 days', 'in_person', 'BMICH', null, 'colombo', null,
   'none', null, null, null, '{}', '{}', null, null, 'pending', false, null,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003', null, null),
  ('00000000-0000-4000-c000-000000000005', null, 'webinars', null, array['career'],
   'Rejected Webinar Example', 'This one was rejected; only its submitter and admins can see it.',
   null, now() + interval '5 days', now() + interval '5 days 1 hour', 'online', null, null, null, null,
   'url', 'https://example.com/register/webinar', 0, null, '{}', '{}', null, null, 'rejected', false, null,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003', null, null),
  ('00000000-0000-4000-c000-000000000006', null, 'career-fairs', 'job-fair', array['career'],
   'Cancelled Kandy Job Fair', 'A career fair that the organiser cancelled after it was approved.',
   null, now() + interval '20 days', now() + interval '20 days 6 hours', 'in_person', 'Kandy City Centre',
   null, 'kandy', null, 'none', null, 0, 500, '{}', '{"cv_required": true}', null, null, 'approved', false,
   now() - interval '1 day', '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now() - interval '3 days'),
  ('00000000-0000-4000-c000-000000000007', null, 'networking', null, array['startups'],
   'Past Founders Mixer', 'An evening mixer for founders and engineers that has already happened.',
   null, now() - interval '20 days', now() - interval '20 days' + interval '3 hours', 'in_person',
   'Galle Face Hotel', null, 'colombo', null, 'none', null, 1500, null, '{}', '{}', null, null, 'approved',
   false, null, '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now() - interval '30 days'),
  -- SEC-8 fixture: must render inert.
  ('00000000-0000-4000-c000-000000000008', null, 'exhibitions', null, array['social-good'],
   'XSS fixture </script><script>alert(1)</script>', 'Markup in every text field must render as text <img src=x onerror=alert(1)>.',
   '<script>alert(1)</script> [click](javascript:alert(1)) <a href="https://example.com" onclick="alert(1)">x</a>',
   now() + interval '40 days', now() + interval '40 days 2 hours', 'in_person', '<b>Venue</b>', null, 'galle',
   null, 'none', null, null, null, array['xss'], '{}', null, null, 'approved', false, null,
   '00000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000001',
   '00000000-0000-4000-a000-000000000001', now());

insert into public.event_people (event_id, name, role, title, link_url, sort) values
  ('00000000-0000-4000-c000-000000000001', 'Speaker One', 'speaker', 'Engineer, Example Co', null, 1),
  ('00000000-0000-4000-c000-000000000002', 'Judge One', 'judge', 'Security lead', 'https://example.com/judge', 1);
insert into public.event_schedule (event_id, starts_at, ends_at, title, sort)
select id, starts_at, starts_at + interval '1 hour', 'Talks', 1 from public.events
where id = '00000000-0000-4000-c000-000000000001';
insert into public.event_prizes (event_id, place_label, amount_lkr, description, sort) values
  ('00000000-0000-4000-c000-000000000002', '1st place', 100000, 'Cash and swag', 1);
update public.event_review set rejection_reason = 'Registration link does not belong to the organiser.'
  where event_id = '00000000-0000-4000-c000-000000000005';
