import { NextResponse } from "next/server";
import { messages } from "@/lib/messages/en";

/**
 * FR-EVT-4 / FR-SEO-10: True HTTP 410 Gone response for events unpublished for abuse.
 */
export function GET() {
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${messages.eventDetail.goneTitle}</title></head><body><h1>410 — ${messages.eventDetail.goneTitle}</h1><p>${messages.eventDetail.goneBody}</p></body></html>`,
    {
      status: 410,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    },
  );
}
