import type { Metadata } from "next";
import { SLT_TIME_ZONE } from "@/lib/format-slt";

/**
 * FR-SEO-2: title and description templates, and the Open Graph / Twitter tags every public page
 * shares. Pure functions, unit-tested; no I/O.
 */

export const SITE_NAME = "Techhub";
export const DESCRIPTION_MAX = 155;
const ELLIPSIS = "…";

/** Collapses whitespace and cuts at a word boundary so the result is at most `max` characters. */
export function truncateAtWord(text: string, max = DESCRIPTION_MAX): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const room = clean.slice(0, max - ELLIPSIS.length + 1);
  const lastSpace = room.lastIndexOf(" ");
  const cut = lastSpace > 0 ? room.slice(0, lastSpace) : room.slice(0, max - ELLIPSIS.length);
  return `${cut.replace(/[\s,;:.\-–—]+$/, "")}${ELLIPSIS}`;
}

/** Markdown to plain text for meta descriptions: drops links, emphasis, headings and list markers. */
export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|[-*+>]|\d+\.)\s+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** `Sat 6 Dec 2026`, in Sri Lanka time. */
export function titleDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SLT_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")} ${get("year")}`;
}

/** `{Title} · {Sat 6 Dec 2026} · {City or Online} | Techhub` (FR-SEO-2). */
export function eventTitleTag(e: { title: string; startsAt: string; mode: string; cityName: string | null }): string {
  const place = e.mode === "online" || !e.cityName ? "Online" : e.cityName;
  return [e.title, titleDate(e.startsAt), place].filter(Boolean).join(" · ") + ` | ${SITE_NAME}`;
}

/** `{Subject} in {City} · {Month Year} | Techhub`, with absent parts omitted (FR-SEO-2). */
export function landingTitleTag(p: { subject: string; city?: string | null; month?: string | null }): string {
  return `${p.subject}${p.city ? ` in ${p.city}` : ""}${p.month ? ` · ${p.month}` : ""} | ${SITE_NAME}`;
}

export const OG_SIZE = { width: 1200, height: 630 } as const;

/** Open Graph and Twitter tags. A page-level `openGraph` replaces the layout's, so each page passes the full set. */
export function socialMetadata(p: {
  title: string;
  description: string;
  path: string;
  image: string;
  imageAlt: string;
  /** Only for the static 1200x630 images; covers come in their own size. */
  imageSize?: { width: number; height: number };
  type?: "website" | "article";
}): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: {
      title: p.title,
      description: p.description,
      url: p.path,
      siteName: SITE_NAME,
      locale: "en_LK",
      type: p.type ?? "website",
      images: [{ url: p.image, ...(p.imageSize ?? {}), alt: p.imageAlt }],
    },
    twitter: {
      card: "summary_large_image",
      title: p.title,
      description: p.description,
      images: [{ url: p.image, alt: p.imageAlt }],
    },
  };
}
