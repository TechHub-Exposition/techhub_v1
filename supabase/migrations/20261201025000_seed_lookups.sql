-- Reference data: cities, event types, subtypes, topics, institutions.
-- PROPOSAL, NOT CONFIRMED: the type/subtype/topic lists below are the coordinator's 2026-12-01
-- proposal and differ from SRS v0.8.1 FR-TYPE-14..17 (see the PR). Production needs these rows,
-- so they live in a migration rather than seed.sql. Until this PR merges, edit this file; after,
-- change them in a new migration (types) or through the admin UI (subtypes, topics, cities).

insert into public.cities (slug, name, district, sort) values
  ('colombo', 'Colombo', 'Colombo', 10),
  ('sri-jayewardenepura-kotte', 'Sri Jayewardenepura Kotte', 'Colombo', 20),
  ('dehiwala-mount-lavinia', 'Dehiwala-Mount Lavinia', 'Colombo', 30),
  ('moratuwa', 'Moratuwa', 'Colombo', 40),
  ('nugegoda', 'Nugegoda', 'Colombo', 50),
  ('malabe', 'Malabe', 'Colombo', 60),
  ('homagama', 'Homagama', 'Colombo', 70),
  ('kelaniya', 'Kelaniya', 'Gampaha', 80),
  ('gampaha', 'Gampaha', 'Gampaha', 90),
  ('negombo', 'Negombo', 'Gampaha', 100),
  ('kandy', 'Kandy', 'Kandy', 110),
  ('galle', 'Galle', 'Galle', 120),
  ('matara', 'Matara', 'Matara', 130),
  ('kurunegala', 'Kurunegala', 'Kurunegala', 140),
  ('jaffna', 'Jaffna', 'Jaffna', 150),
  ('vavuniya', 'Vavuniya', 'Vavuniya', 160),
  ('trincomalee', 'Trincomalee', 'Trincomalee', 170),
  ('batticaloa', 'Batticaloa', 'Batticaloa', 180),
  ('ampara', 'Ampara', 'Ampara', 190),
  ('anuradhapura', 'Anuradhapura', 'Anuradhapura', 200),
  ('ratnapura', 'Ratnapura', 'Ratnapura', 210),
  ('badulla', 'Badulla', 'Badulla', 220),
  ('other', 'Other', null, 1000);

-- Text fields in details are plain text and may not contain links (checked by the events trigger);
-- only *_url fields hold links, and those must be https.
insert into public.event_types (slug, name, sort, schema_org_type, sections, section_labels, details_schema) values
  ('meetups', 'Meetup / Talk', 10, 'Event', array['people', 'schedule'],
    '{"people": "Speakers", "schedule": "Schedule"}',
    '{"type": "object", "additionalProperties": false, "properties": {}}'),
  ('workshops', 'Workshop / Bootcamp', 20, 'EducationEvent', array['people', 'schedule', 'faq'],
    '{"people": "Instructors", "schedule": "Agenda", "faq": "FAQ"}',
    '{"type": "object", "additionalProperties": false, "properties": {
       "prerequisites": {"type": "string", "maxLength": 300},
       "what_to_bring": {"type": "string", "maxLength": 300},
       "level": {"type": "string", "enum": ["beginner", "intermediate", "advanced", "all"]}}}'),
  ('hackathons', 'Hackathon & Competition', 30, 'Event', array['prizes', 'schedule', 'people', 'orgs', 'faq'],
    '{"people": "Judges & mentors", "schedule": "Flow", "orgs": "Sponsors", "prizes": "Prizes", "faq": "FAQ & rules"}',
    '{"type": "object", "additionalProperties": false, "properties": {
       "team_size_min": {"type": "integer", "minimum": 1, "maximum": 50},
       "team_size_max": {"type": "integer", "minimum": 1, "maximum": 50},
       "eligibility": {"type": "string", "maxLength": 300},
       "submission_deadline": {"type": "string", "maxLength": 40,
         "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?(Z|[+-][0-9]{2}:[0-9]{2})$"}}}'),
  ('conferences', 'Conference / Summit', 40, 'Event', array['people', 'schedule', 'orgs', 'faq'],
    '{"people": "Speakers", "schedule": "Tracks", "orgs": "Sponsors & partners", "faq": "FAQ"}',
    '{"type": "object", "additionalProperties": false, "properties": {}}'),
  ('career-fairs', 'Career Fair', 50, 'BusinessEvent', array['orgs', 'schedule', 'faq'],
    '{"orgs": "Companies", "schedule": "Schedule", "faq": "FAQ"}',
    '{"type": "object", "additionalProperties": false, "properties": {
       "audience": {"type": "string", "maxLength": 200},
       "cv_required": {"type": "boolean"}}}'),
  ('webinars', 'Webinar', 60, 'Event', array['people', 'schedule'],
    '{"people": "Speakers", "schedule": "Schedule"}',
    '{"type": "object", "additionalProperties": false, "properties": {
       "platform": {"type": "string", "maxLength": 60}}}'),
  ('networking', 'Networking / Social', 70, 'SocialEvent', array['people', 'schedule'],
    '{"people": "Hosts", "schedule": "Schedule"}',
    '{"type": "object", "additionalProperties": false, "properties": {}}'),
  ('exhibitions', 'Exhibition / Showcase', 80, 'ExhibitionEvent', array['orgs', 'people', 'schedule', 'faq'],
    '{"orgs": "Exhibitors", "people": "Judges & guests", "schedule": "Schedule", "faq": "FAQ"}',
    '{"type": "object", "additionalProperties": false, "properties": {}}');

insert into public.event_subtypes (type, slug, name, sort, details_schema) values
  ('hackathons', 'software', 'Software/App', 10, '{"properties": {}}'),
  ('hackathons', 'startup', 'Startup/Idea', 20, '{"properties": {
     "stage": {"type": "string", "enum": ["idea", "mvp"]},
     "investor_judging": {"type": "boolean"}}}'),
  ('hackathons', 'ctf', 'CTF', 30, '{"properties": {
     "ctf_format": {"type": "string", "enum": ["jeopardy", "attack_defense", "mixed"]},
     "platform_url": {"type": "string", "maxLength": 500, "pattern": "^https://[^\\s<>\"]+$"}}}'),
  ('hackathons', 'buildathon', 'Buildathon', 40, '{"properties": {}}'),
  ('hackathons', 'datathon', 'Datathon', 50, '{"properties": {
     "dataset_provided": {"type": "boolean"}}}'),
  ('hackathons', 'makeathon', 'Makeathon', 60, '{"properties": {
     "hardware": {"type": "string", "enum": ["provided", "bring_your_own", "mixed"]},
     "rules_url": {"type": "string", "maxLength": 500, "pattern": "^https://[^\\s<>\"]+$"}}}'),
  ('hackathons', 'social-impact', 'Social Impact', 70, '{"properties": {}}'),
  ('hackathons', 'robotics', 'Robotics', 80, '{"properties": {
     "hardware": {"type": "string", "enum": ["provided", "bring_your_own", "mixed"]},
     "rules_url": {"type": "string", "maxLength": 500, "pattern": "^https://[^\\s<>\"]+$"}}}'),
  ('hackathons', 'coding-contest', 'Coding Contest', 90, '{"properties": {}}'),
  ('hackathons', 'design-challenge', 'Design/UI Challenge', 100, '{"properties": {}}'),
  ('meetups', 'tech-talk', 'Tech Talk', 10, '{"properties": {}}'),
  ('meetups', 'panel', 'Panel', 20, '{"properties": {}}'),
  ('meetups', 'community-meetup', 'Community Meetup', 30, '{"properties": {}}'),
  ('meetups', 'fireside-chat', 'Fireside Chat', 40, '{"properties": {}}'),
  ('workshops', 'hands-on', 'Hands-on Workshop', 10, '{"properties": {}}'),
  ('workshops', 'bootcamp', 'Bootcamp (multi-day)', 20, '{"properties": {}}'),
  ('workshops', 'certification-prep', 'Certification Prep', 30, '{"properties": {}}'),
  ('conferences', 'academic', 'Academic/Research', 10, '{"properties": {}}'),
  ('conferences', 'industry', 'Industry', 20, '{"properties": {}}'),
  ('conferences', 'developer', 'Developer Conference', 30, '{"properties": {}}'),
  ('career-fairs', 'job-fair', 'Job Fair', 10, '{"properties": {}}'),
  ('career-fairs', 'internship-fair', 'Internship Fair', 20, '{"properties": {}}'),
  ('career-fairs', 'open-day', 'Company Open Day', 30, '{"properties": {}}');

insert into public.topics (slug, name, sort) values
  ('ai-ml', 'AI & Machine Learning', 10),
  ('data', 'Data Science & Analytics', 20),
  ('web', 'Web Development', 30),
  ('mobile', 'Mobile Development', 40),
  ('cloud-devops', 'Cloud & DevOps', 50),
  ('security', 'Cybersecurity', 60),
  ('blockchain', 'Blockchain & Web3', 70),
  ('iot-embedded', 'IoT & Embedded', 80),
  ('robotics-hardware', 'Robotics & Hardware', 90),
  ('game-dev', 'Game Development', 100),
  ('design-ux', 'UI/UX & Design', 110),
  ('software-engineering', 'Software Engineering & Architecture', 120),
  ('open-source', 'Open Source', 130),
  ('startups', 'Startups & Entrepreneurship', 140),
  ('product', 'Product & Project Management', 150),
  ('networking-infra', 'Networking & Infrastructure', 160),
  ('emerging-tech', 'Quantum & Emerging Tech', 170),
  ('career', 'Career & Soft Skills', 180),
  ('social-good', 'Tech for Social Good', 190);

-- State universities first, then major non-state degree-awarding institutes (no schools, OI-13).
-- Websites are left empty for admins to fill rather than guessed here.
insert into public.institutions (slug, name, short_name, kind, city) values
  ('university-of-colombo', 'University of Colombo', 'UoC', 'university', 'colombo'),
  ('ucsc', 'University of Colombo School of Computing', 'UCSC', 'university', 'colombo'),
  ('university-of-peradeniya', 'University of Peradeniya', 'UoP', 'university', 'kandy'),
  ('university-of-sri-jayewardenepura', 'University of Sri Jayewardenepura', 'USJ', 'university', 'nugegoda'),
  ('university-of-kelaniya', 'University of Kelaniya', 'UoK', 'university', 'kelaniya'),
  ('university-of-moratuwa', 'University of Moratuwa', 'UoM', 'university', 'moratuwa'),
  ('university-of-jaffna', 'University of Jaffna', 'UoJ', 'university', 'jaffna'),
  ('university-of-ruhuna', 'University of Ruhuna', 'UoR', 'university', 'matara'),
  ('eastern-university', 'Eastern University, Sri Lanka', 'EUSL', 'university', 'batticaloa'),
  ('south-eastern-university', 'South Eastern University of Sri Lanka', 'SEUSL', 'university', 'ampara'),
  ('rajarata-university', 'Rajarata University of Sri Lanka', 'RUSL', 'university', 'anuradhapura'),
  ('sabaragamuwa-university', 'Sabaragamuwa University of Sri Lanka', 'SUSL', 'university', 'ratnapura'),
  ('wayamba-university', 'Wayamba University of Sri Lanka', 'WUSL', 'university', 'kurunegala'),
  ('uva-wellassa-university', 'Uva Wellassa University', 'UWU', 'university', 'badulla'),
  ('university-of-vavuniya', 'University of Vavuniya', 'UoV', 'university', 'vavuniya'),
  ('open-university', 'The Open University of Sri Lanka', 'OUSL', 'university', 'sri-jayewardenepura-kotte'),
  ('kdu', 'General Sir John Kotelawala Defence University', 'KDU', 'university', 'dehiwala-mount-lavinia'),
  ('sliit', 'Sri Lanka Institute of Information Technology', 'SLIIT', 'institute', 'malabe'),
  ('nsbm', 'NSBM Green University', 'NSBM', 'institute', 'homagama'),
  ('iit', 'Informatics Institute of Technology', 'IIT', 'institute', 'colombo'),
  ('apiit', 'Asia Pacific Institute of Information Technology', 'APIIT', 'institute', 'colombo'),
  ('icbt', 'ICBT Campus', 'ICBT', 'institute', 'colombo'),
  ('nibm', 'National Institute of Business Management', 'NIBM', 'institute', 'colombo'),
  ('sltc', 'Sri Lanka Technology Campus', 'SLTC', 'institute', 'other'),
  ('cinec', 'CINEC Campus', 'CINEC', 'institute', 'malabe'),
  ('horizon-campus', 'Horizon Campus', 'Horizon', 'institute', 'malabe');
