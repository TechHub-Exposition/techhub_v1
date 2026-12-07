import { describe, expect, it } from "vitest";
import { buildIndexNowRequest, INDEXNOW_ENDPOINT, isIndexNowEnabled, isValidIndexNowKey } from "./indexnow";

const KEY = "test-indexnow-key";
const PROD = "https://techhub.exposition.lk";

describe("buildIndexNowRequest (FR-SEO-14)", () => {
  it("builds one request containing the event URL and the key location", () => {
    const req = buildIndexNowRequest(PROD, KEY, ["/e/hackx-2026-12-10", "/"]);
    expect(req?.url).toBe(INDEXNOW_ENDPOINT);
    expect(req?.init.method).toBe("POST");
    expect(JSON.parse(req!.init.body)).toEqual({
      host: "techhub.exposition.lk",
      key: KEY,
      keyLocation: `${PROD}/${KEY}.txt`,
      urlList: [`${PROD}/e/hackx-2026-12-10`, `${PROD}/`],
    });
  });

  it("de-duplicates URLs", () => {
    const req = buildIndexNowRequest(PROD, KEY, ["/e/a", "/e/a"]);
    expect(JSON.parse(req!.init.body).urlList).toHaveLength(1);
  });

  it("does nothing outside production, without a key, or with an invalid key or no paths", () => {
    expect(buildIndexNowRequest("http://localhost:3000", KEY, ["/e/a"])).toBeNull();
    expect(buildIndexNowRequest("https://techhub-dev.techhub-exposition.workers.dev", KEY, ["/e/a"])).toBeNull();
    expect(buildIndexNowRequest(undefined, KEY, ["/e/a"])).toBeNull();
    expect(buildIndexNowRequest(PROD, undefined, ["/e/a"])).toBeNull();
    expect(buildIndexNowRequest(PROD, "short", ["/e/a"])).toBeNull();
    expect(buildIndexNowRequest(PROD, KEY, [])).toBeNull();
  });
});

describe("isValidIndexNowKey", () => {
  it("accepts 8-128 chars of letters, digits and dashes", () => {
    expect(isValidIndexNowKey(KEY)).toBe(true);
    expect(isValidIndexNowKey("has space in it!")).toBe(false);
    expect(isValidIndexNowKey("../etc/passwd")).toBe(false);
  });
});

describe("isIndexNowEnabled", () => {
  it("is on only for production with a valid key", () => {
    expect(isIndexNowEnabled(PROD, KEY)).toBe(true);
    expect(isIndexNowEnabled("http://localhost:3000", KEY)).toBe(false);
    expect(isIndexNowEnabled(PROD, undefined)).toBe(false);
    expect(isIndexNowEnabled(PROD, "short")).toBe(false);
  });
});
