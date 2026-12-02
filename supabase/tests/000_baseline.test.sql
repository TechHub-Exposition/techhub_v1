-- Baseline invariants. These hold for any schema and must keep passing as tables are added.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

-- SEC-1: every table in an API-exposed schema has RLS enabled.
select is_empty(
  $$ select n.nspname || '.' || c.relname
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p')
       and n.nspname in ('public', 'graphql_public')
       and not c.relrowsecurity $$,
  'every table in public has RLS enabled'
);

-- SEC-12
select is(
  (select array_to_string(rolconfig, ',') from pg_roles where rolname = 'anon') ~ 'statement_timeout=3s',
  true, 'anon statement_timeout is 3s');
select is(
  (select array_to_string(rolconfig, ',') from pg_roles where rolname = 'authenticated') ~ 'statement_timeout=5s',
  true, 'authenticated statement_timeout is 5s');

-- The private schema is not exposed by the Data API. API roles have USAGE (RLS policies call
-- private.is_admin() as the querying role) but cannot create objects there.
select ok(not has_schema_privilege('anon', 'private', 'CREATE'), 'anon cannot create in schema private');
select ok(not has_schema_privilege('authenticated', 'private', 'CREATE'), 'authenticated cannot create in schema private');

-- Default privileges: a new public table is not readable or writable by API roles until granted.
create table public.__pgtap_default_grants (id int);
select ok(not has_table_privilege('anon', 'public.__pgtap_default_grants', 'SELECT'),
  'new tables are not readable by anon by default');
select ok(not has_table_privilege('authenticated', 'public.__pgtap_default_grants', 'INSERT'),
  'new tables are not writable by authenticated by default');

select * from finish();
rollback;
