-- Baseline hardening. Contains no application tables: the schema lands in a separate PR.
--
-- Rules every later migration follows (see CLAUDE.md):
--   * Enable RLS on a table in the same migration that creates it (SEC-1).
--   * Grant table/column privileges explicitly; nothing is reachable by default (SEC-3).
--   * Privileged logic goes in `private` SECURITY DEFINER functions with search_path = '' (SEC-2).

-- Private schema for helper functions (e.g. private.is_admin()). Not exposed by the Data API.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- New tables, sequences and functions in `public` are NOT reachable by API roles until a migration
-- grants them. This makes column-level grants (SEC-3) the default rather than an afterthought.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;

-- SEC-12: statement timeouts per API role.
alter role anon set statement_timeout = '3s';
alter role authenticated set statement_timeout = '5s';
