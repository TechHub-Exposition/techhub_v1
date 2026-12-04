-- FR-SEED-4: dev seed data must give the UI realistic rows for every type, subtype and topic.
-- Not a security invariant like the other test files, but a gap here means a new type/subtype/
-- topic added to the lookups silently has no fixture in supabase/seed.sql.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select is_empty(
  $$ select t.slug from public.event_types t
     where not exists (select 1 from public.events e where e.type = t.slug) $$,
  'every event type has at least one seeded event (FR-SEED-4)');

select is_empty(
  $$ select s.type || ':' || s.slug from public.event_subtypes s
     where not exists (
       select 1 from public.events e where e.type = s.type and e.subtype = s.slug
     ) $$,
  'every event subtype has at least one seeded event (FR-SEED-4)');

select is_empty(
  $$ select t.slug from public.topics t
     where not exists (
       select 1 from public.events e where t.slug = any(e.topics)
     ) $$,
  'every topic has at least one seeded event (FR-SEED-4)');

select * from finish();
rollback;
