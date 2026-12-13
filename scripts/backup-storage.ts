#!/usr/bin/env -S pnpm exec tsx
/**
 * NFR-REL-3: copies every object in the public image buckets into <output-dir>/<bucket>/<name>
 * and writes <output-dir>/manifest.json. Run weekly by .github/workflows/backup-storage.yml, which
 * then tars, `age`-encrypts and uploads the directory as an artifact.
 *
 * No service-role key: the object list comes from storage.objects over SUPABASE_DB_URL (the same
 * read-only use backup.yml makes of it), and the files come from the buckets' public URLs.
 * Restore: scripts/restore-storage.ts (`make restore-storage`).
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

/** Buckets whose objects are referenced from the database (see private.list_orphaned_covers). */
export const BACKUP_BUCKETS = ["event-covers", "page-logos"] as const;

type ObjectRow = { bucket_id: string; name: string; size: string | null; mimetype: string | null };
export type ManifestEntry = { bucket: string; name: string; bytes: number; contentType: string | null };

function fail(message: string): never {
  console.error(`backup-storage: ${message}`);
  process.exit(1);
}

async function main() {
  const dbUrl = process.env.SUPABASE_DB_URL;
  const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, "");
  const outDir = process.argv[2];
  if (!dbUrl) fail("SUPABASE_DB_URL is not set.");
  if (!supabaseUrl) fail("SUPABASE_URL is not set.");
  if (!outDir) fail("usage: backup-storage.ts <output-dir>");

  const root = path.resolve(outDir);
  await mkdir(root, { recursive: true });

  const sql = postgres(dbUrl, { max: 1 });
  let rows: ObjectRow[];
  try {
    rows = await sql<ObjectRow[]>`
      select bucket_id, name, metadata->>'size' as size, metadata->>'mimetype' as mimetype
      from storage.objects
      where bucket_id = any(${BACKUP_BUCKETS as unknown as string[]})
        and name not like '%/.emptyFolderPlaceholder'
      order by bucket_id, name`;
  } finally {
    await sql.end();
  }

  const manifest: ManifestEntry[] = [];
  let totalBytes = 0;
  for (const row of rows) {
    const dest = path.resolve(root, row.bucket_id, row.name);
    if (!dest.startsWith(root + path.sep)) fail(`refusing to write outside ${root}: ${row.bucket_id}/${row.name}`);

    const url = `${supabaseUrl}/storage/v1/object/public/${row.bucket_id}/${row.name.split("/").map(encodeURIComponent).join("/")}`;
    const res = await fetch(url);
    if (!res.ok) fail(`download failed (${res.status}): ${row.bucket_id}/${row.name}`);
    const buf = Buffer.from(await res.arrayBuffer());

    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, buf, { mode: 0o600 });
    manifest.push({ bucket: row.bucket_id, name: row.name, bytes: buf.byteLength, contentType: row.mimetype });
    totalBytes += buf.byteLength;
  }

  await writeFile(
    path.join(root, "manifest.json"),
    `${JSON.stringify({ buckets: BACKUP_BUCKETS, backedUpAt: new Date().toISOString(), objectCount: manifest.length, totalBytes, objects: manifest }, null, 2)}\n`,
    { mode: 0o600 },
  );
  console.log(`backup-storage: ${manifest.length} object(s), ${totalBytes} bytes.`);
}

main().catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)));
