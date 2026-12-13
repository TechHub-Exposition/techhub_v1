#!/usr/bin/env -S pnpm exec tsx
/**
 * NFR-REL-3 restore: uploads every object listed in <backup-dir>/manifest.json (written by
 * scripts/backup-storage.ts) back to the same bucket and key, so events.cover_path and
 * pages.logo_path resolve again. Objects that already exist are skipped, never overwritten.
 *
 * Run by a human (`make restore-storage DIR=...`), never by CI or an agent (AGENTS.md rule 10).
 * Needs SUPABASE_URL and SUPABASE_SECRET_KEY of the TARGET project. Restored objects have no
 * `owner` (they were written with the secret key): public reads and admin deletes work, but the
 * original uploader can no longer delete them through the app.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { ManifestEntry } from "./backup-storage";

function fail(message: string): never {
  console.error(`restore-storage: ${message}`);
  process.exit(1);
}

async function main() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const dir = process.argv[2];
  if (!supabaseUrl || !secretKey) fail("SUPABASE_URL and SUPABASE_SECRET_KEY (target project) must be set.");
  if (!dir) fail("usage: restore-storage.ts <decrypted-backup-dir>");

  const root = path.resolve(dir);
  const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8")) as { objects: ManifestEntry[] };
  const storage = createClient(supabaseUrl, secretKey, { auth: { persistSession: false } }).storage;

  let uploaded = 0;
  let skipped = 0;
  for (const o of manifest.objects) {
    const src = path.resolve(root, o.bucket, o.name);
    if (!src.startsWith(root + path.sep)) fail(`refusing to read outside ${root}: ${o.bucket}/${o.name}`);
    const body = await readFile(src);
    const { error } = await storage.from(o.bucket).upload(o.name, body, {
      contentType: o.contentType ?? "application/octet-stream",
      upsert: false,
    });
    if (!error) uploaded += 1;
    else if (/exists|duplicate/i.test(error.message)) skipped += 1;
    else fail(`upload failed for ${o.bucket}/${o.name}: ${error.message}`);
  }
  console.log(`restore-storage: ${uploaded} uploaded, ${skipped} already present, ${manifest.objects.length} in manifest.`);
}

main().catch((err: unknown) => fail(err instanceof Error ? err.message : String(err)));
