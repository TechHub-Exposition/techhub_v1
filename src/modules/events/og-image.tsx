import { ImageResponse } from "next/og";
import { OG_SIZE, titleDate, truncateAtWord } from "@/lib/seo-meta";
import type { OgEvent, OgLanding } from "./og";

/** Brand colours from globals.css: black surface, gold accent. */
const BG = "#0c0c0c";
const GOLD = "#c9a25f";
const GOLD_LIGHT = "#e8c896";
const MUTED = "#9a9a9a";

// Long-lived once the URL carries a version (`?v=<updated_at>`), so a changed event gets a new URL.
export const OG_CACHE_VERSIONED = "public, max-age=31536000, s-maxage=31536000, immutable";
export const OG_CACHE_UNVERSIONED = "public, max-age=3600, s-maxage=86400";

function Frame({ eyebrow, title, footer }: { eyebrow: string; title: string; footer: string }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: BG,
        padding: 72,
        borderLeft: `12px solid ${GOLD}`,
        color: "#ffffff",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", fontSize: 30, letterSpacing: 4, textTransform: "uppercase", color: GOLD_LIGHT }}>
        {eyebrow}
      </div>
      <div style={{ display: "flex", fontSize: title.length > 70 ? 56 : 72, fontWeight: 700, lineHeight: 1.1 }}>{title}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 32, color: MUTED }}>
        <span style={{ display: "flex" }}>{footer}</span>
        <span style={{ display: "flex", color: GOLD, fontWeight: 700 }}>Techhub by Exposition</span>
      </div>
    </div>
  );
}

export function renderEventImage(e: OgEvent, versioned: boolean): ImageResponse {
  const place = e.mode === "online" || !e.cityName ? "Online" : e.cityName;
  return new ImageResponse(
    <Frame
      eyebrow={e.subtypeName ? `${e.typeName} · ${e.subtypeName}` : e.typeName}
      title={truncateAtWord(e.title, 110)}
      footer={`${titleDate(e.startsAt)} · ${place}`}
    />,
    { ...OG_SIZE, headers: { "Cache-Control": versioned ? OG_CACHE_VERSIONED : OG_CACHE_UNVERSIONED } },
  );
}

export function renderLandingImage(l: OgLanding): ImageResponse {
  return new ImageResponse(<Frame eyebrow={l.label} title={l.heading} footer="Tech events in Sri Lanka" />, {
    ...OG_SIZE,
    headers: { "Cache-Control": OG_CACHE_UNVERSIONED },
  });
}
