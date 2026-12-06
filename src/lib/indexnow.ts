import { PROD_ORIGIN } from "./robots-headers";

/**
 * FR-SEO-14: IndexNow tells Bing, Yandex and others about changed URLs. Google ignores it (its
 * levers are sitemap `lastmod` and Search Console). The key is public by design: it is served at
 * `/{key}.txt` so the search engine can verify ownership, so it is a plain env var, not a secret.
 */
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

const KEY_PATTERN = /^[A-Za-z0-9-]{8,128}$/;
const MAX_URLS_PER_REQUEST = 10_000;

export function isValidIndexNowKey(key: string | undefined): key is string {
  return typeof key === "string" && KEY_PATTERN.test(key);
}

/** True only for the production origin with a valid key; everything else must not even look up URLs. */
export function isIndexNowEnabled(siteUrl: string | undefined, key: string | undefined): boolean {
  return buildIndexNowRequest(siteUrl, key, ["/"]) !== null;
}

export type IndexNowRequest = { url: string; init: { method: "POST"; headers: Record<string, string>; body: string } };

/**
 * Builds the IndexNow POST for site-relative `paths`. Returns null (do nothing) unless the build is
 * the production origin with a valid key: dev and previews carry seed data and are noindex.
 */
export function buildIndexNowRequest(
  siteUrl: string | undefined,
  key: string | undefined,
  paths: Iterable<string>,
): IndexNowRequest | null {
  if (!isValidIndexNowKey(key)) return null;
  let origin: string;
  try {
    origin = new URL(siteUrl ?? "").origin;
  } catch {
    return null;
  }
  if (origin !== PROD_ORIGIN) return null;

  const urlList = [...new Set([...paths].map((p) => `${PROD_ORIGIN}${p === "/" ? "/" : p}`))].slice(
    0,
    MAX_URLS_PER_REQUEST,
  );
  if (urlList.length === 0) return null;

  return {
    url: INDEXNOW_ENDPOINT,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({
        host: new URL(PROD_ORIGIN).host,
        key,
        keyLocation: `${PROD_ORIGIN}/${key}.txt`,
        urlList,
      }),
    },
  };
}
