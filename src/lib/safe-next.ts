/**
 * FR-AUTH-5 / threat model 2.2: the post-login return path accepts only same-origin relative
 * paths that start with a single "/". Anything else falls back to "/".
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/";
  if (!raw.startsWith("/")) return "/";
  // "//evil.com" and "/\evil.com" are protocol-relative in browsers.
  if (raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  // Control characters and backslashes anywhere are never needed in our paths.
  if (/[\u0000-\u001f\\]/.test(raw)) return "/";
  try {
    const base = "https://techhub.invalid";
    const url = new URL(raw, base);
    if (url.origin !== base) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}
