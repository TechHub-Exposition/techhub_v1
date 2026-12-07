import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { buildIndexNowRequest } from "@/lib/indexnow";

/**
 * FR-SEO-14: pings IndexNow with changed public URLs. Never throws and never blocks the caller:
 * a failed ping must not fail a publish. Runs in `waitUntil` on Workers so the request outlives
 * the response; falls back to a detached promise elsewhere (tests, `next dev`).
 */
export function pingIndexNow(paths: Iterable<string>): void {
  const req = buildIndexNowRequest(
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.INDEXNOW_KEY,
    paths,
  );
  if (!req) return;

  const sent = (JSON.parse(req.init.body) as { urlList: string[] }).urlList;
  const task = fetch(req.url, req.init)
    .then((res) => {
      console.info(`[indexnow] submitted ${sent.length} url(s), status ${res.status}: ${sent.join(" ")}`);
    })
    .catch((err: unknown) => {
      console.error("[indexnow] ping failed", err);
    });

  try {
    getCloudflareContext().ctx.waitUntil(task);
  } catch {
    // Not on Workers (tests, plain `next dev`): the detached promise above is enough.
  }
}
