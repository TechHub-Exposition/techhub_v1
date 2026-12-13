/** Event URLs in one place (UI-1, FR-EVT-4). */
export const eventPath = (slug: string) => `/e/${slug}`;
/**
 * FR-SEO-3 (SRS v0.8.6): static 1200x630 Open Graph image per event type in public/og/, used when
 * an event has no cover and for landing pages. No runtime rendering (Workers Free size/CPU limits).
 */
const OG_TYPES = new Set([
  "meetups", "workshops", "hackathons", "conferences", "career-fairs", "webinars", "networking", "exhibitions",
]);
export const ogImageForType = (type?: string | null) => `/og/${type && OG_TYPES.has(type) ? type : "default"}.png`;
/** Downloadable .ics calendar endpoint for an event (FR-CAL-1). */
export const eventIcsPath = (slug: string) => `/e/${slug}/ics`;
/** Submitter/admin preview of a pending or rejected event (FR-EVT-4). */
export const eventPreviewPath = (slug: string) => `/me/events/${slug}`;
/** Edit form (FR-SUB-8, issue #30). Until that lands the link 404s. */
export const eventEditPath = (slug: string) => `/me/events/${slug}/edit`;
