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

insert into public.pages (id, handle, name, type, description, city, status, verified,
                          created_by, approved_at, institution_id, links)
values
  ('00000000-0000-4000-b000-000000000001', 'colombo_devs', 'Colombo Developers', 'community',
   'A monthly meetup for software developers in Colombo.', 'colombo', 'approved',
   true, '00000000-0000-4000-a000-000000000002', now(), null,
   '{"website": "https://example.com/colombo-devs"}'),
  ('00000000-0000-4000-b000-000000000002', 'uom_cs_club', 'UoM Computer Society', 'university_club',
   'Student computing society.', 'moratuwa', 'approved',
   false, '00000000-0000-4000-a000-000000000003', now(),
   (select id from public.institutions where slug = 'university-of-moratuwa'), '{}'),
  ('00000000-0000-4000-b000-000000000003', 'pending_page', 'Pending Page', 'company',
   'Waiting for admin review.', 'kandy', 'pending',
   false, '00000000-0000-4000-a000-000000000003', null, null, '{}');

insert into public.events (id, slug, type, subtype, topics, title, summary, description_md, starts_at, ends_at,
  mode, venue_name, address, city, online_url, registration_mode, registration_url, price_lkr, capacity, tags,
  details, host_page_id, host_institution_id, status, auto_approved, cancelled_at, submitted_by, created_by,
  approved_by, approved_at)
values
  ('00000000-0000-4000-c000-000000000001', null, 'meetups', 'community-meetup', array['web', 'cloud-devops'],
   'Colombo Devs Monthly Meetup', 'Sample meetup: talks on web performance and serverless, followed by networking.',
   E'This sample event brings developers together for two practical talks and an informal community discussion.\n\n## What to expect\n\n- A practical introduction to web performance\n- Lessons from deploying serverless applications\n- Time to meet other developers over tea\n\nAll experience levels are welcome. This listing is fictional and registration is a placeholder.',
   now() + interval '7 days', now() + interval '7 days 3 hours', 'in_person', 'Hatch Works', 'Colombo 01',
   'colombo', null, 'url', 'https://example.com/register/meetup', 0, 120, array['javascript', 'serverless'],
   '{}', '00000000-0000-4000-b000-000000000001', null, 'approved', true, null,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002', null, now()),
  ('00000000-0000-4000-c000-000000000002', null, 'hackathons', 'ctf', array['security'],
   'Island CTF Qualifier', 'Sample hackathon: an online security challenge for university teams.',
   E'This fictional capture-the-flag event invites teams to solve beginner-friendly security challenges online.\n\n## Challenge areas\n\n- Web security and cryptography\n- Digital forensics and reverse engineering\n- A final scoreboard and community walkthrough\n\nTeams of two to four can participate. Links and prizes are examples only.', now() + interval '14 days', now() + interval '15 days', 'online', null, null, null,
   'https://example.com/ctf/play', 'url', 'https://example.com/ctf/register', 0, 200, array['ctf'],
   '{"team_size_min": 2, "team_size_max": 4, "eligibility": "University students and recent graduates", "ctf_format": "jeopardy", "platform_url": "https://example.com/ctf/play"}',
   '00000000-0000-4000-b000-000000000002',
   (select id from public.institutions where slug = 'university-of-moratuwa'), 'approved', false, null,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000003', null, 'workshops', 'hands-on', array['ai-ml', 'data'],
   'Intro to LLM Apps Workshop', 'Sample workshop: build a small retrieval app with open models.',
   E'This fictional hands-on workshop walks through a small question-answering application using a document collection and an open model.\n\n## You will practice\n\n- Preparing a small document collection\n- Retrieving relevant passages for a question\n- Testing and improving the response\n\nBring a laptop and basic Python knowledge. The venue and registration link are examples.', now() + interval '10 days', now() + interval '10 days 4 hours', 'hybrid', 'SLIIT Malabe', 'Malabe',
   'malabe', 'https://example.com/stream', 'url', 'https://example.com/register/llm', 2500, 40,
   array['llm', 'python'], '{"level": "beginner", "prerequisites": "Basic Python knowledge", "what_to_bring": "A laptop with Python installed"}', null,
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

-- FR-SEED-4: the 8 events above already hit every status (pending/approved/rejected), a
-- cancelled and a past event, and all 3 modes. These 18 fill in every remaining event subtype
-- and topic so each has at least one fixture row; all in_person/approved to keep them simple.
insert into public.events (id, type, subtype, topics, title, summary, starts_at, ends_at, mode,
  venue_name, city, registration_mode, registration_url, status, auto_approved, submitted_by,
  created_by, approved_by, approved_at)
values
  ('00000000-0000-4000-c000-000000000009', 'hackathons', 'software', array['web', 'mobile'],
   'Software Sprint Hackathon', 'A weekend hackathon for teams building a full web or mobile app from scratch.',
   now() + interval '41 days', now() + interval '42 days', 'in_person', 'Hatch Works', 'colombo',
   'url', 'https://example.com/register/software-sprint', 'approved', false,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-00000000000a', 'hackathons', 'startup', array['startups', 'product'],
   'Startup Idea Hackathon', 'Pitch and prototype a startup idea over one intense weekend.',
   now() + interval '43 days', now() + interval '44 days', 'in_person', 'SLIIT Malabe', 'malabe',
   'url', 'https://example.com/register/startup-hack', 'approved', false,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-00000000000b', 'hackathons', 'buildathon', array['iot-embedded', 'robotics-hardware'],
   'Hardware Buildathon', 'Teams build a working IoT or robotics prototype over two days.',
   now() + interval '45 days', now() + interval '46 days', 'in_person', 'UoM Engineering Faculty', 'moratuwa',
   'url', 'https://example.com/register/buildathon', 'approved', false,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-00000000000c', 'hackathons', 'datathon', array['data', 'open-source'],
   'Open Data Datathon', 'Analyse an open dataset and publish findings as open-source notebooks.',
   now() + interval '47 days', now() + interval '48 days', 'in_person', 'UCSC', 'colombo',
   'url', 'https://example.com/register/datathon', 'approved', false,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-00000000000d', 'hackathons', 'makeathon', array['robotics-hardware', 'emerging-tech'],
   'Emerging Tech Makeathon', 'Build a hardware demo using whatever emerging tech kit you can get your hands on.',
   now() + interval '49 days', now() + interval '50 days', 'in_person', 'SLIIT Malabe', 'malabe',
   'url', 'https://example.com/register/makeathon', 'approved', false,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-00000000000e', 'hackathons', 'social-impact', array['social-good', 'career'],
   'Social Impact Hackathon', 'Build a tech solution for a local NGO over one weekend.',
   now() + interval '51 days', now() + interval '52 days', 'in_person', 'Hatch Works', 'colombo',
   'url', 'https://example.com/register/social-impact-hack', 'approved', false,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-00000000000f', 'hackathons', 'robotics', array['robotics-hardware', 'iot-embedded'],
   'Campus Robotics Challenge', 'Build and race a small autonomous robot on a set course.',
   now() + interval '53 days', now() + interval '54 days', 'in_person', 'UoM Engineering Faculty', 'moratuwa',
   'url', 'https://example.com/register/robotics-challenge', 'approved', false,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000010', 'hackathons', 'coding-contest', array['software-engineering', 'open-source'],
   'Competitive Coding Contest', 'A timed algorithmic coding contest, solo entries only.',
   now() + interval '55 days', now() + interval '55 days 4 hours', 'in_person', 'UCSC', 'colombo',
   'url', 'https://example.com/register/coding-contest', 'approved', false,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000011', 'hackathons', 'design-challenge', array['design-ux', 'product'],
   'UI/UX Design Challenge', 'Redesign a real product screen and pitch the rationale to judges.',
   now() + interval '56 days', now() + interval '56 days 6 hours', 'in_person', 'Hatch Works', 'colombo',
   'url', 'https://example.com/register/design-challenge', 'approved', false,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000012', 'meetups', 'tech-talk', array['blockchain', 'web'],
   'Blockchain Tech Talk', 'A single deep-dive talk on building on public blockchains.',
   now() + interval '8 days', now() + interval '8 days 2 hours', 'in_person', 'Hatch Works', 'colombo',
   'url', 'https://example.com/register/blockchain-talk', 'approved', false,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000013', 'meetups', 'panel', array['career', 'networking-infra'],
   'Infra Careers Panel', 'A panel of infrastructure engineers on networking and platform careers.',
   now() + interval '9 days', now() + interval '9 days 2 hours', 'in_person', 'UCSC', 'colombo',
   'url', 'https://example.com/register/infra-panel', 'approved', false,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000014', 'meetups', 'fireside-chat', array['startups', 'product'],
   'Founders Fireside Chat', 'An informal fireside chat with two local startup founders.',
   now() + interval '11 days', now() + interval '11 days 1 hour', 'in_person', 'Hatch Works', 'colombo',
   'url', 'https://example.com/register/fireside-chat', 'approved', false,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000015', 'workshops', 'bootcamp', array['game-dev', 'mobile'],
   'Mobile Game Dev Bootcamp', 'A two-day bootcamp building a small mobile game end to end.',
   now() + interval '12 days', now() + interval '13 days', 'in_person', 'SLIIT Malabe', 'malabe',
   'url', 'https://example.com/register/game-dev-bootcamp', 'approved', false,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000016', 'workshops', 'certification-prep', array['cloud-devops', 'security'],
   'Cloud Security Certification Prep', 'A half-day crash course ahead of a cloud security certification exam.',
   now() + interval '16 days', now() + interval '16 days 5 hours', 'in_person', 'UCSC', 'colombo',
   'url', 'https://example.com/register/cert-prep', 'approved', false,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000017', 'conferences', 'academic', array['ai-ml', 'data'],
   'Academic AI Research Day', 'Short research talks from university AI and data science labs.',
   now() + interval '35 days', now() + interval '35 days 8 hours', 'in_person', 'University of Colombo', 'colombo',
   'url', 'https://example.com/register/academic-ai-day', 'approved', false,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000018', 'conferences', 'industry', array['software-engineering', 'product'],
   'Industry Engineering Summit', 'Industry talks on engineering practice and product delivery.',
   now() + interval '36 days', now() + interval '36 days 8 hours', 'in_person', 'BMICH', 'colombo',
   'url', 'https://example.com/register/industry-summit', 'approved', false,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-000000000019', 'career-fairs', 'internship-fair', array['career', 'startups'],
   'Startup Internship Fair', 'Local startups meet students for internship placements.',
   now() + interval '22 days', now() + interval '22 days 6 hours', 'in_person', 'Kandy City Centre', 'kandy',
   'none', null, 'approved', false,
   '00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000002',
   '00000000-0000-4000-a000-000000000001', now()),
  ('00000000-0000-4000-c000-00000000001a', 'career-fairs', 'open-day', array['career', 'networking-infra'],
   'Company Open Day: Network Engineering', 'A single company''s open day for network and infrastructure roles.',
   now() + interval '23 days', now() + interval '23 days 6 hours', 'in_person', 'Colombo 03 Office', 'colombo',
   'none', null, 'approved', false,
   '00000000-0000-4000-a000-000000000003', '00000000-0000-4000-a000-000000000003',
   '00000000-0000-4000-a000-000000000001', now());

insert into public.event_people (event_id, name, role, title, link_url, sort) values
  ('00000000-0000-4000-c000-000000000001', 'Amara Silva', 'speaker', 'Software engineer (sample)', null, 1),
  ('00000000-0000-4000-c000-000000000001', 'Nimal Perera', 'speaker', 'Cloud developer (sample)', null, 2),
  ('00000000-0000-4000-c000-000000000002', 'Kavindi Fernando', 'judge', 'Security engineer (sample)', null, 1),
  ('00000000-0000-4000-c000-000000000002', 'Ravi Jayasinghe', 'mentor', 'Security researcher (sample)', null, 2),
  ('00000000-0000-4000-c000-000000000003', 'Tharushi De Silva', 'instructor', 'Machine learning engineer (sample)', null, 1);
insert into public.event_schedule (event_id, starts_at, ends_at, title, sort)
select id, starts_at, starts_at + interval '1 hour', 'Talks', 1 from public.events
where id = '00000000-0000-4000-c000-000000000001';
insert into public.event_schedule (event_id, starts_at, ends_at, title, description, sort)
select id, starts_at + interval '1 hour', starts_at + interval '2 hours', 'Serverless in practice', 'A short talk followed by questions.', 2 from public.events where id = '00000000-0000-4000-c000-000000000001'
union all
select id, starts_at + interval '2 hours', ends_at, 'Community networking', 'Meet fellow attendees and continue the discussion.', 3 from public.events where id = '00000000-0000-4000-c000-000000000001'
union all
select id, starts_at, starts_at + interval '1 hour', 'Welcome and challenge briefing', 'Meet the organisers and learn how the challenge works.', 1 from public.events where id = '00000000-0000-4000-c000-000000000002'
union all
select id, starts_at + interval '1 hour', ends_at, 'CTF challenges', 'Solve challenges with your team and submit flags.', 2 from public.events where id = '00000000-0000-4000-c000-000000000002'
union all
select id, starts_at, starts_at + interval '1 hour', 'Introduction and setup', 'Set up the tools and explore the example data.', 1 from public.events where id = '00000000-0000-4000-c000-000000000003'
union all
select id, starts_at + interval '1 hour', starts_at + interval '3 hours', 'Build the application', 'Work through retrieval and generation exercises.', 2 from public.events where id = '00000000-0000-4000-c000-000000000003'
union all
select id, starts_at + interval '3 hours', ends_at, 'Testing and questions', 'Compare results and discuss next steps.', 3 from public.events where id = '00000000-0000-4000-c000-000000000003';
insert into public.event_prizes (event_id, place_label, amount_lkr, description, sort) values
  ('00000000-0000-4000-c000-000000000002', '1st place', 100000, 'Cash and swag', 1);
insert into public.event_orgs (event_id, name, kind, tier_label, sort) values
  ('00000000-0000-4000-c000-000000000002', 'Example Security Community', 'partner', 'Community partner', 1);
insert into public.event_faq (event_id, kind, question, answer, sort) values
  ('00000000-0000-4000-c000-000000000002', 'faq', 'Who can participate?', 'This sample challenge is for teams of two to four university students or recent graduates.', 1),
  ('00000000-0000-4000-c000-000000000002', 'rule', 'What are the rules?', 'Work only on the designated challenge systems and do not share flags with other teams.', 2),
  ('00000000-0000-4000-c000-000000000003', 'faq', 'What should I bring?', 'Bring a laptop with Python installed and an interest in building a small application.', 1);
update public.events set social_links = '{"website": "https://example.com/ctf", "linkedin": "https://www.linkedin.com/company/example", "facebook": "https://www.facebook.com/example", "instagram": "https://www.instagram.com/example"}'
where id = '00000000-0000-4000-c000-000000000002';
insert into public.event_key_dates (event_id, kind, title, at)
select e.id, d.kind, d.title, e.starts_at + d.shift
from public.events e
cross join (values
  ('registration_opens', 'Registration opens', interval '-60 days'),
  ('registration_closes', 'Registration closes', interval '-3 days'),
  ('other', 'Workshop', interval '-20 days'),
  ('deadline', 'Proposal deadline', interval '-2 days'),
  ('main_event', 'Final', interval '0 days')) as d (kind, title, shift)
where e.id = '00000000-0000-4000-c000-000000000002';
update public.event_review set rejection_reason = 'Registration link does not belong to the organiser.'
  where event_id = '00000000-0000-4000-c000-000000000005';
