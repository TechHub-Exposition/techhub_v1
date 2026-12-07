import { describe, expect, it } from "vitest";
import {
  canonicalRedirectTarget,
  canonicalUrl,
  isCanonicalPath,
  trailingSlashRedirectTarget,
} from "./canonical";

describe("canonicalRedirectTarget (FR-SEO-7)", () => {
  it("lowercases and strips the trailing slash: /E/Slug/ -> /e/slug", () => {
    expect(canonicalRedirectTarget("/E/Slug/", "")).toBe("/e/slug");
  });

  it("leaves an already canonical URL alone", () => {
    expect(canonicalRedirectTarget("/e/hack-2026-12-20", "")).toBeNull();
    expect(canonicalRedirectTarget("/events/hackathons/in/colombo", "?page=2")).toBeNull();
  });

  it("drops tracking parameters and keeps the rest in order", () => {
    expect(canonicalRedirectTarget("/e/a", "?utm_source=x&page=2&fbclid=1&utm_medium=y")).toBe(
      "/e/a?page=2",
    );
    expect(canonicalRedirectTarget("/p/acme", "?gclid=abc")).toBe("/p/acme");
  });

  it("collapses duplicate slashes", () => {
    expect(canonicalRedirectTarget("/events//hackathons", "")).toBe("/events/hackathons");
  });

  it("ignores routes outside the canonical-form prefixes", () => {
    expect(canonicalRedirectTarget("/Me/Settings/", "?utm_source=x")).toBeNull();
    expect(canonicalRedirectTarget("/auth/callback", "?code=abc")).toBeNull();
    expect(canonicalRedirectTarget("/events-fake", "")).toBeNull();
  });

  it("does not match prefixes by substring", () => {
    expect(isCanonicalPath("/ex")).toBe(false);
    expect(isCanonicalPath("/EVENTS")).toBe(true);
  });
});

describe("canonicalUrl", () => {
  it("is absolute on the production origin", () => {
    expect(canonicalUrl("/e/a")).toBe("https://techhub.exposition.lk/e/a");
    expect(canonicalUrl("/")).toBe("https://techhub.exposition.lk");
  });
});

describe("trailingSlashRedirectTarget (FR-SEO-7, other routes)", () => {
  it("strips trailing slashes and keeps case and query", () => {
    expect(trailingSlashRedirectTarget("/privacy/", "")).toBe("/privacy");
    expect(trailingSlashRedirectTarget("/u/Some_Handle//", "?a=1")).toBe("/u/Some_Handle?a=1");
  });

  it("leaves the root and slash-less paths alone", () => {
    expect(trailingSlashRedirectTarget("/", "")).toBeNull();
    expect(trailingSlashRedirectTarget("/privacy", "")).toBeNull();
  });
});
