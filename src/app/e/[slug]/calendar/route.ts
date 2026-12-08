import { NextResponse } from "next/server";
import { eventIcsPath } from "@/modules/events";

export async function GET(request: Request, { params }: RouteContext<"/e/[slug]/calendar">) {
  const { slug } = await params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 140) {
    return new Response(null, { status: 404 });
  }
  return NextResponse.redirect(new URL(eventIcsPath(slug), request.url), 308);
}
