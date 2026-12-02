import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import kvIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/kv-incremental-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";
import doQueue from "@opennextjs/cloudflare/overrides/queue/do-queue";

// Cache stack: docs/decisions/0002-kv-incremental-cache.md.
// KV incremental cache (binding NEXT_INC_CACHE_KV) instead of R2, because R2 needs a payment card
// on the account. KV Free allows 1,000 writes/day per ACCOUNT (dev + prod together): keep ISR
// `revalidate` at 3600 or more and refresh on demand with revalidatePath / revalidateTag.
//
// To move back to R2 once the account has R2 enabled:
//   1. import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
//      and set `incrementalCache: r2IncrementalCache` below;
//   2. in wrangler.jsonc replace each `kv_namespaces` NEXT_INC_CACHE_KV entry with an `r2_buckets`
//      entry { "binding": "NEXT_INC_CACHE_R2_BUCKET", "bucket_name": "techhub-<env>-opennext-cache" }.
export default defineCloudflareConfig({
  incrementalCache: kvIncrementalCache,
  tagCache: d1NextTagCache,
  queue: doQueue,
});
