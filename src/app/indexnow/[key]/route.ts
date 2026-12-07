import { isValidIndexNowKey } from "@/lib/indexnow";

// FR-SEO-14: serves the IndexNow ownership key. next.config.ts rewrites `/{key}.txt` here. Only
// the configured key answers; anything else is a plain 404.
export async function GET(_req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  const expected = process.env.INDEXNOW_KEY;
  if (!isValidIndexNowKey(expected) || key !== expected) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(expected, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
