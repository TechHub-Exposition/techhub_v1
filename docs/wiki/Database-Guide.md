# Database guide

Most of Techhub's rules live in `supabase/migrations/`. Mistakes here are the ones that leak data, so
the lead reviews every change under `supabase/`.

## Main tables

```mermaid
erDiagram
  profiles ||--o{ events : submits
  profiles ||--o{ page_members : "belongs to"
  pages ||--o{ page_members : "owners and admins"
  pages ||--o{ events : hosts
  pages ||--o{ series_editions : "past editions"
  institutions ||--o{ pages : "linked to"
  event_types ||--o{ events : "type of"
  events ||--o{ reactions : receives
  events ||--o{ comments : has
  events ||--o{ event_schedule : has
  profiles ||--o{ notifications : receives
```

| Group | Tables |
|---|---|
| People | `profiles` (public), `profile_private`, `user_roles`, `organiser_requests` |
| Events | `events`, `event_review`, and the sections `event_people`, `event_schedule`, `event_orgs`, `event_prizes`, `event_faq`, `event_key_dates` |
| Pages | `pages`, `page_members`, `page_follows`, `page_review`, `series_editions`, `ownership_transfers` |
| Lists | `event_types`, `event_subtypes`, `topics`, `cities`, `institutions`, `landing_copy` |
| Community | `reactions`, `comments`, `reports`, `notifications` |
| Records | `audit_log`: who changed what. No API user can edit it |

The `private` schema holds helper functions and tables the API cannot reach, such as the email queue.

## Add a migration

1. `make db-start`, then `make db-reset` for a clean copy.
2. Write the SQL by hand in a new timestamped file, or change the local database and run `make db-diff NAME=add_thing`.
3. For a new table, in the **same file**: enable row-level security, add policies, and grant only what each role needs. New tables start with no access.
4. Add tests in `supabase/tests/` for a visitor, a member, the owner and an admin. Test that the wrong person is refused.
5. Run:

   ```sh
   make db-reset && make db-test && make db-lint
   make db-types    # commit the regenerated types
   ```

6. Open the pull request. After it merges, staging is migrated automatically. Production is migrated by the next release.

## Rules

- **Never edit a merged migration.** Add a new one.
- **Migrations run before the new site goes live.** To drop or rename something the live site reads, first release code that no longer reads it, then drop it in a later release.
- A `SECURITY DEFINER` function must set `search_path = ''` and check the caller itself.
- Check roles with `private.is_admin()`. Never trust `user_metadata` or a column the user can write.
- Change production's structure only through a migration, never in the dashboard.
- Store times as `timestamptz`; show them in `Asia/Colombo`.

## Add an admin

Only the lead does this, in the SQL Editor, after the person has signed in once:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = '<their-email>';
```

To remove one:

```sql
delete from public.user_roles
where role = 'admin'
  and user_id = (select id from auth.users where email = '<their-email>');
```

Check that it says one row changed. Production can send a phone alert for every change to this table.
