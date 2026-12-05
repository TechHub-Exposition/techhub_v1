#!/usr/bin/env -S pnpm exec tsx
/**
 * NFR-COST-3: deletes orphaned event/page/article/sponsor images from Storage. Lists candidates
 * with private.list_orphaned_covers() (SUPABASE_DB_URL, the storage_cleanup role — see
 * supabase/migrations/20261204120000_account_deletion_and_cover_cleanup.sql), then removes them
 * through the Storage API (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY), which is the only way to
 * actually free the backing file rather than just its storage.objects row. Each removal is
 * logged to audit_log via private.log_orphaned_cover_deleted(), same connection as the list.
 *
 * Safety cap: if the orphan list for a bucket is an implausibly large share of that bucket, the
 * path-matching convention (private.is_storage_path vs. the bucket's real RLS/upload policy) has
 * probably drifted, and deleting on faith would wipe live covers. Abort everything, delete
 * nothing, rather than guess.
 *
 * Run by .github/workflows/cleanup-orphaned-covers.yml on a weekly schedule, in the
 * `storage-cleanup` GitHub environment — never from an agent, per AGENTS.md rule 10.
 */
import { createClient } from "@supabase/supabase-js";
import postgres from "postgres";

const SAFETY_MAX_SHARE = 0.2; // abort if orphans are more than this share of a bucket's objects
const SAFETY_MAX_COUNT = 200; // ...or more than this many, regardless of share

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

    for (const [bucketId, names] of byBucket) {
      const [{ count }] = await sql<{ count: string }[]>`
        select count(*) from storage.objects where bucket_id = ${bucketId}
      `;
      const total = Number(count);
      const share = total > 0 ? names.length / total : 1;
      if (names.length > SAFETY_MAX_COUNT || share > SAFETY_MAX_SHARE) {
        usageError(
          `refusing to delete: ${names.length} of ${total} objects in "${bucketId}" look ` +
            `orphaned (${(share * 100).toFixed(0)}%). That's an implausible share for live ` +
            `covers, more likely a path-matching bug. Deleting nothing; check ` +
            `private.list_orphaned_covers() against the bucket's actual upload convention first.`,
        );
      }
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
        await sql`select private.log_orphaned_cover_deleted(${bucketId}, ${name})`;
        deleted += 1;
      }
    }

    console.log(`cleanup-orphaned-covers: deleted ${deleted} of ${orphans.length} orphaned cover(s).`);
  } finally {
    await sql.end();
  }
}

main();
