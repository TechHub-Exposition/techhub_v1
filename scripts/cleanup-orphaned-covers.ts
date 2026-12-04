#!/usr/bin/env -S pnpm exec tsx
/**
 * NFR-COST-3: deletes orphaned event/page/article/sponsor images from Storage. Lists candidates
 * with private.list_orphaned_covers() (SUPABASE_DB_URL, the storage_cleanup role — see
 * supabase/migrations/20261204120000_account_deletion_and_cover_cleanup.sql), then removes them
 * through the Storage API (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY), which is the only way to
 * actually free the backing file rather than just its storage.objects row. Each removal is
 * logged to audit_log via private.audit(), same connection as the list.
 *
 * Run by .github/workflows/cleanup-orphaned-covers.yml on a weekly schedule, in the
 * `storage-cleanup` GitHub environment — never from an agent, per AGENTS.md rule 10.
 */
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

function usageError(message: string): never {
  console.error(`cleanup-orphaned-covers: ${message}`);
  process.exit(1);
}

async function main() {
  const dbUrl = process.env.SUPABASE_DB_URL;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!dbUrl) usageError("SUPABASE_DB_URL is not set.");
  if (!supabaseUrl) usageError("SUPABASE_URL is not set.");
  if (!serviceRoleKey) usageError("SUPABASE_SERVICE_ROLE_KEY is not set.");

  const sql = postgres(dbUrl, { max: 1 });
  const storage = createClient(supabaseUrl, serviceRoleKey).storage;

  try {
    const orphans = await sql<{ bucket_id: string; name: string }[]>`
      select bucket_id, name from private.list_orphaned_covers()
    `;
    if (orphans.length === 0) {
      console.log("cleanup-orphaned-covers: nothing to delete.");
      return;
    }

    const byBucket = new Map<string, string[]>();
    for (const row of orphans) {
      byBucket.set(row.bucket_id, [...(byBucket.get(row.bucket_id) ?? []), row.name]);
    }

    let deleted = 0;
    for (const [bucketId, names] of byBucket) {
      const { data, error } = await storage.from(bucketId).remove(names);
      if (error) {
        console.error(`cleanup-orphaned-covers: bucket ${bucketId}: ${error.message}`);
        process.exitCode = 1;
        continue;
      }
      const removedNames = new Set((data ?? []).map((f) => f.name));
      for (const name of names) {
        if (!removedNames.has(name)) {
          console.error(`cleanup-orphaned-covers: ${bucketId}/${name} was not removed.`);
          process.exitCode = 1;
          continue;
        }
        await sql`select private.audit('storage.orphaned_cover_deleted', 'storage.objects', ${name}, null, ${sql.json({ bucket_id: bucketId })})`;
        deleted += 1;
      }
    }

    console.log(`cleanup-orphaned-covers: deleted ${deleted} of ${orphans.length} orphaned cover(s).`);
  } finally {
    await sql.end();
  }
}

main();
