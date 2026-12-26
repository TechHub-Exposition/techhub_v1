import { describe, expect, it } from "vitest";
import { parseCspReports, readCapped } from "./csp-report";

const legacy = (over: Record<string, unknown> = {}) => ({
  "csp-report": {
    "document-uri": "https://techhub.exposition.lk/auth/callback?code=secret",
    "effective-directive": "script-src-elem",
    "blocked-uri": "https://evil.example/x.js?token=1",
    "source-file": "https://techhub.exposition.lk/e/ctf",
    disposition: "report",
    ...over,
  },
});

describe("parseCspReports (SEC-9)", () => {
  it("reads both report formats and drops query strings", () => {
    const expected = {
      directive: "script-src-elem",
      blocked: "https://evil.example/x.js",
      page: "https://techhub.exposition.lk/auth/callback",
      source: "https://techhub.exposition.lk/e/ctf",
      disposition: "report",
    };
    expect(parseCspReports(legacy())).toEqual([expected]);
    expect(parseCspReports([{
      type: "csp-violation",
      body: {
        documentURL: "https://techhub.exposition.lk/auth/callback?code=secret",
        effectiveDirective: "script-src-elem",
        blockedURL: "https://evil.example/x.js?token=1",
        sourceFile: "https://techhub.exposition.lk/e/ctf",
        disposition: "report",
      },
    }])).toEqual([expected]);
  });

  it("cannot forge log lines or flood the log", () => {
    const [violation] = parseCspReports(legacy({ "blocked-uri": `inline\n[csp] forged${"x".repeat(5000)}` }));
    expect(violation.blocked).not.toContain("\n");
    expect(violation.blocked.length).toBeLessThanOrEqual(200);
    const many = Array.from({ length: 50 }, () => ({ type: "csp-violation", body: { effectiveDirective: "img-src" } }));
    expect(parseCspReports(many)).toHaveLength(5);
  });

  it("ignores browser extensions, other report types and junk", () => {
    expect(parseCspReports(legacy({ "source-file": "chrome-extension://abc/inject.js" }))).toEqual([]);
    expect(parseCspReports(legacy({ "source-file": "moz-extension" }))).toEqual([]);
    expect(parseCspReports([{ type: "deprecation", body: {} }, null, 3])).toEqual([]);
    for (const junk of [null, "x", 3, {}, { "csp-report": [] }]) expect(parseCspReports(junk)).toEqual([]);
  });
});

describe("readCapped", () => {
  const post = (body: string) => new Request("https://x.test", { method: "POST", body });
  it("returns the body up to the limit and null past it", async () => {
    expect(await readCapped(post("abcd"), 4)).toBe("abcd");
    expect(await readCapped(post("abcde"), 4)).toBeNull();
  });
});
