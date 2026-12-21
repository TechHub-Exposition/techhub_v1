-- Database security invariants (AGENTS.md security rules 1-3, SEC-1). Read-only.
-- Run with `make db-security-check`: CI runs it on the local DB, Release runs it on techhub-prod
-- right after migrating, so a table or function made by hand in the dashboard is caught too.
-- Fails (non-zero exit) with the list of offenders; prints "ok" otherwise.
--
-- Covers what Supabase's Security Advisor reports as errors for our schemas. Still open the
-- Advisor after each release (docs/runbooks/alerts-and-keys.md): it checks more than this.
\set ON_ERROR_STOP on
set default_transaction_read_only = on;
begin read only;

do $$
declare
  v_problems text[];
begin
  select coalesce(array_agg(p order by p), '{}') into v_problems from (
    -- 1. Every table in an API-exposed schema has RLS (advisor: rls_disabled_in_public).
    select 'table without RLS: ' || n.nspname || '.' || c.relname as p
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and n.nspname in ('public', 'graphql_public')
      and not c.relrowsecurity
    union all
    -- 2. Views an API role can read run with the caller's rights, or they bypass RLS
    --    (advisor: security_definer_view).
    select 'view without security_invoker: ' || n.nspname || '.' || c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('v', 'm') and n.nspname in ('public', 'graphql_public')
      and not coalesce('security_invoker=true' = any(c.reloptions)
                       or 'security_invoker=on' = any(c.reloptions), false)
      and (has_table_privilege('anon', c.oid, 'select')
           or has_table_privilege('authenticated', c.oid, 'select'))
    union all
    -- 3. SECURITY DEFINER functions pin search_path (rule 3; advisor: function_search_path_mutable).
    select 'security definer function without search_path: ' || n.nspname || '.' || p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.prosecdef and n.nspname in ('public', 'private')
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg
                      where cfg like 'search_path=%')
    union all
    -- 4. No API role can write to the role table directly (rule 3: roles only via SQL/RPC).
    select 'API role can write public.user_roles: ' || r
    from unnest(array['anon', 'authenticated']) r
    where to_regclass('public.user_roles') is not null
      and (has_table_privilege(r, 'public.user_roles', 'insert')
           or has_table_privilege(r, 'public.user_roles', 'update')
           or has_table_privilege(r, 'public.user_roles', 'delete'))
  ) x;

  if cardinality(v_problems) > 0 then
    raise exception E'db-security-check failed:\n  %', array_to_string(v_problems, E'\n  ');
  end if;
  raise notice 'db-security-check: ok';
end;
$$;

rollback;
