/**
 * SEC-9: turns browser CSP violation reports into short log lines. Anyone can post to the endpoint,
 * so everything here is untrusted: sizes are capped and control characters removed. Query strings
 * are dropped because they can carry sign-in codes or search text.
 */
export const CSP_REPORT_PATH = "/api/csp-report";
export const MAX_REPORT_BYTES = 16_384;
const MAX_REPORTS = 5;
const MAX_FIELD = 200;

export type CspViolation = { directive: string; blocked: string; page: string; source: string; disposition: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function field(value: unknown): string {
  if (typeof value !== "string") return "";
  // Control characters go so nobody can forge a second log line.
  return value.split(/[?#]/, 1)[0].replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, "").slice(0, MAX_FIELD);
}

/** Browser extensions inject into every page and trip any policy; they say nothing about our site. */
const isExtension = (value: string) => /^[a-z-]+-extension(:|$)/i.test(value);

/** Accepts both formats: `report-uri` ({"csp-report": {...}}) and the Reporting API ([{type, body}]). */
export function parseCspReports(payload: unknown): CspViolation[] {
  const bodies = Array.isArray(payload)
    ? payload.slice(0, MAX_REPORTS).flatMap((r) => (isRecord(r) && r.type === "csp-violation" && isRecord(r.body) ? [r.body] : []))
    : isRecord(payload) && isRecord(payload["csp-report"]) ? [payload["csp-report"]] : [];
  return bodies
    .map((b) => ({
      directive: field(b.effectiveDirective ?? b["effective-directive"] ?? b["violated-directive"]),
      blocked: field(b.blockedURL ?? b["blocked-uri"]),
      page: field(b.documentURL ?? b["document-uri"]),
      source: field(b.sourceFile ?? b["source-file"]),
      disposition: field(b.disposition),
    }))
    .filter((v) => v.directive && !isExtension(v.blocked) && !isExtension(v.source));
}

/** Reads at most `limit` bytes; null when the body is larger, so a huge post costs nothing to refuse. */
export async function readCapped(request: Request, limit = MAX_REPORT_BYTES): Promise<string | null> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}
