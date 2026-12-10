import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const BUCKET = "event-covers";
const PAGE_SIZE = 1000;

type ManifestEntry = {
  path: string;
  bytes: number;
};

async function listObjectsRecursively(supabase: SupabaseClient, prefix = ""): Promise<string[]> {
  const paths: string[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase.storage.from(BUCKET).list(prefix, {
      limit: PAGE_SIZE,
      offset,
      sortBy: { column: "name", order: "asc" },
    });

    if (error) {
      throw new Error(`Failed to list "${BUCKET}/${prefix}": ${error.message}`);
    }
    if (!data || data.length === 0) break;

    for (const item of data) {
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      // Supabase Storage returns id === null for virtual folder prefixes.
      if (item.id === null) {
        const nested = await listObjectsRecursively(supabase, fullPath);
        paths.push(...nested);
      } else if (item.name !== ".emptyFolderPlaceholder") {
        paths.push(fullPath);
      }
    }

    if (data.length < PAGE_SIZE) break;
    offset += data.length;
  }

  return paths;
}

async function main() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const outDir = process.argv[2] ?? process.env.BACKUP_OUT_DIR;

  if (!supabaseUrl || !secretKey) {
    throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be set.");
  }
  if (!outDir) {
    throw new Error("Usage: tsx scripts/backup-storage.ts <output-dir> (or set BACKUP_OUT_DIR).");
  }

  const resolvedOutDir = path.resolve(outDir);
  await mkdir(resolvedOutDir, { recursive: true });

  const supabase = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const objectPaths = await listObjectsRecursively(supabase);
  const manifest: ManifestEntry[] = [];
  let totalBytes = 0;

  for (const objectPath of objectPaths) {
    const destPath = path.resolve(resolvedOutDir, objectPath);
    if (!destPath.startsWith(resolvedOutDir + path.sep)) {
      throw new Error(`Refusing to write outside output directory: ${objectPath}`);
    }

    const { data, error } = await supabase.storage.from(BUCKET).download(objectPath);
    if (error || !data) {
      throw new Error(`Failed to download "${BUCKET}/${objectPath}": ${error?.message ?? "empty response"}`);
    }

    const buf = Buffer.from(await data.arrayBuffer());
    await mkdir(path.dirname(destPath), { recursive: true });
    await writeFile(destPath, buf, { mode: 0o600 });

    manifest.push({ path: objectPath, bytes: buf.byteLength });
    totalBytes += buf.byteLength;
  }

  const manifestPayload = {
    bucket: BUCKET,
    backedUpAt: new Date().toISOString(),
    objectCount: manifest.length,
    totalBytes,
    objects: manifest,
  };
  await writeFile(path.join(resolvedOutDir, "manifest.json"), JSON.stringify(manifestPayload, null, 2) + "\n", {
    mode: 0o600,
  });

  console.log(`Backed up ${manifest.length} object(s) (${totalBytes} bytes) from ${BUCKET}.`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
