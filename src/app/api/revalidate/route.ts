import { isAuthorizedRevalidate, revalidatePublishedEvent, revalidateRequestSchema } from "@/modules/events";

const headers = { "X-Robots-Tag": "noindex", "Cache-Control": "no-store" };

/**
 * FR-SEED-2: called by scripts/seed-import.ts (Actions > Seed import) after it inserts events
 * directly in Postgres, so home, calendar, landing, event and page routes refresh now instead of
 * at their next hourly ISR revalidation. Bearer REVALIDATE_SECRET (a Worker secret); 404 when the
 * secret is not configured. It only marks cached pages stale: no data is read or returned.
 */
export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return new Response(null, { status: 404, headers });
  if (!isAuthorizedRevalidate(request.headers.get("authorization"), secret)) {
    return new Response(null, { status: 401, headers });
  }
  const parsed = revalidateRequestSchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return new Response(null, { status: 400, headers });
  revalidatePublishedEvent({ slugs: parsed.data.slugs, pageHandles: parsed.data.pageHandles });
  return Response.json(
    { ok: true, slugs: parsed.data.slugs.length, pageHandles: parsed.data.pageHandles.length },
    { headers },
  );
}
