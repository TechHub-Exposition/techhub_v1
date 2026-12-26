import { parseCspReports, readCapped } from "@/lib/csp-report";

const headers = { "X-Robots-Tag": "noindex", "Cache-Control": "no-store" };
const TYPES = ["application/csp-report", "application/reports+json", "application/json"];

/**
 * SEC-9: CSP violation reports go to Workers Logs (search for "[csp]"), never to KV or the database.
 * The answer is always empty, so nothing the sender wrote comes back.
 */
export async function POST(request: Request) {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!TYPES.includes(type)) return new Response(null, { status: 415, headers });
  const body = await readCapped(request);
  if (body === null) return new Response(null, { status: 413, headers });
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400, headers });
  }
  for (const violation of parseCspReports(payload)) console.warn("[csp]", JSON.stringify(violation));
  return new Response(null, { status: 204, headers });
}
