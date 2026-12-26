-- Privilege invariants across the whole schema (SEC-1..3, threat model §2.4).
-- When you add an RPC, add it to the allowlist below on purpose.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select is(
  (select string_agg(n.nspname || '.' || p.proname, ', ' order by n.nspname, p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'EXECUTE')),
  'private.can_edit_event, private.is_admin, private.is_https_url, private.is_page_member, '
  'private.is_page_owner, private.is_storage_path, public.engagement_score, public.event_reaction_counts, public.event_route_status, '
  'public.get_public_profile, public.list_comments, public.page_follower_counts, public.search_events',
  'anon can execute only the allowlisted functions');

select is(
  (select string_agg(n.nspname || '.' || p.proname, ', ' order by n.nspname, p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  'private.can_edit_event, private.has_role, private.is_admin, private.is_event_submitter, private.is_https_url, '
  'private.is_organiser, private.is_page_member, '
  'private.is_page_owner, private.is_storage_path, public.add_page_member, public.admin_list_events, public.admin_list_organiser_requests, public.admin_list_organisers, public.admin_list_pages, public.admin_platform_stats, public.admin_reassign_page_owner, '
  'public.admin_transfer, '
  'public.approve_event, public.approve_page, public.approve_page_edit, public.can_moderate_event_comments, public.cancel_event, public.cancel_transfer, '
  'public.delete_comment, public.delete_my_account, public.delete_notifications, public.engagement_score, public.event_reaction_counts, public.event_route_status, '
  'public.get_admin_note, public.get_article_body, '
  'public.get_public_profile, public.get_submitter_contact, public.hide_comment, public.institution_feed, public.is_current_admin, '
  'public.link_page_institution, public.list_comments, public.list_page_members, public.mark_institution_seen, public.mark_notifications_read, public.merge_institution, public.merge_page, '
  'public.my_pages, public.my_publishing_rights, public.notification_unread_count, public.page_follower_counts, public.possible_duplicates, public.published_without_review, '
  'public.reject_event, public.reject_page, public.reject_page_edit, public.remove_page_member, public.request_organiser, public.resolve_institution_request, public.resolve_organiser_request, public.resolve_report, '
  'public.respond_transfer, public.revert_event_edit, public.review_article, public.review_series_edition, public.revoke_organiser, public.search_events, public.set_admin_note, '
  'public.set_verified, '
  'public.start_transfer, public.unhide_comment, public.unpublish_all, public.unpublish_event',
  'authenticated can execute only the allowlisted functions');

select is_empty(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prosecdef
       and not coalesce(p.proconfig, '{}') @> array['search_path=""'] $$,
  'every SECURITY DEFINER function sets search_path = empty');

select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and (has_table_privilege('anon', c.oid, 'INSERT') or has_table_privilege('anon', c.oid, 'UPDATE')
            or has_table_privilege('anon', c.oid, 'DELETE') or has_any_column_privilege('anon', c.oid, 'INSERT')
            or has_any_column_privilege('anon', c.oid, 'UPDATE')) $$,
  'anon cannot write any table');

select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'v'
       and not coalesce(c.reloptions, '{}') @> array['security_invoker=true'] $$,
  'every view in public is security_invoker');

select ok(not has_any_column_privilege('authenticated', 'public.user_roles', 'SELECT')
          and not has_any_column_privilege('authenticated', 'public.user_roles', 'INSERT')
          and not has_any_column_privilege('anon', 'public.user_roles', 'SELECT'),
  'user_roles has no API grants (SEC-2)');

select ok(not has_table_privilege('authenticated', 'public.audit_log', 'INSERT')
          and not has_table_privilege('authenticated', 'public.audit_log', 'UPDATE')
          and not has_table_privilege('authenticated', 'public.audit_log', 'DELETE')
          and not has_table_privilege('anon', 'public.audit_log', 'SELECT'),
  'audit_log is append-only for API roles (SEC-10)');

-- SEC-3: columns users must never write directly.
select is_empty(
  $$ select t || '.' || c from (values
       ('events', 'status'), ('events', 'submitted_by'), ('events', 'approved_by'), ('events', 'approved_at'),
       ('events', 'auto_approved'), ('events', 'cancelled_at'), ('events', 'slug'), ('events', 'created_by'),
       ('events', 'removed_at'), ('profiles', 'verified'), ('profiles', 'id'), ('pages', 'verified'),
       ('pages', 'institution_id'), ('pages', 'status'), ('pages', 'added_by_techhub'), ('comments', 'hidden'),
       ('comments', 'author_id'), ('reports', 'status'), ('reports', 'priority'), ('reports', 'reporter_id'),
       ('articles', 'status'), ('articles', 'author_id'), ('institution_requests', 'status'),
       ('institution_requests', 'user_id'), ('event_review', 'rejection_reason'))
       as x (t, c)
     where has_column_privilege('authenticated', 'public.' || t, c, 'UPDATE')
        or has_column_privilege('authenticated', 'public.' || t, c, 'INSERT') $$,
  'privileged columns are not writable by authenticated (SEC-3)');

select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and has_table_privilege('authenticated', c.oid, 'TRUNCATE') $$,
  'no table can be truncated by authenticated');

-- has_column_privilege() names the column's own schema: Postgres may evaluate it before the
-- table_schema = 'public' filter, and 'public.' || table_name then hits auth.users and errors.
-- NFR-PRIV-1: no column named like an email column is readable by anon or authenticated, other
-- than pages.contact_email - a page's own published public contact address (FR-PAGE-1..6), not a
-- personal account email.
select is_empty(
  $$ select table_name || '.' || column_name from information_schema.columns c
     where table_schema = 'public' and column_name ilike '%email%'
       and not (table_name = 'pages' and column_name = 'contact_email')
       and (has_column_privilege('anon', format('%I.%I', table_schema, table_name), column_name, 'SELECT')
            or has_column_privilege('authenticated', format('%I.%I', table_schema, table_name), column_name, 'SELECT')) $$,
  'no anon/authenticated-readable column is named like an email column');

-- NFR-PRIV-1: for seeded data, no anon/authenticated-readable column actually holds an email-like
-- value either (belt and suspenders: the check above is by name, this one is by content), again
-- excepting pages.contact_email.
create function pg_temp.email_leaks() returns table(location text) language plpgsql as $$
declare
  r record;
  leak_count bigint;
begin
  for r in
    select distinct c.table_name, c.column_name
    from information_schema.columns c
    where c.table_schema = 'public' and c.data_type in ('text', 'character varying', 'character')
      and not (c.table_name = 'pages' and c.column_name = 'contact_email')
      and (has_column_privilege('anon', format('%I.%I', c.table_schema, c.table_name), c.column_name, 'SELECT')
           or has_column_privilege('authenticated', format('%I.%I', c.table_schema, c.table_name), c.column_name, 'SELECT'))
  loop
    execute format('select count(*) from public.%I where %I like %L', r.table_name, r.column_name, '%@%')
      into leak_count;
    if leak_count > 0 then
      return query select r.table_name || '.' || r.column_name;
    end if;
  end loop;
end;
$$;
select is_empty($$ select * from pg_temp.email_leaks() $$,
  'no anon/authenticated-readable column holds an email-like value for seeded users');

select * from finish();
rollback;
