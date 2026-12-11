/** Event URLs in one place (UI-1, FR-EVT-4). */
export const eventPath = (slug: string) => `/e/${slug}`;
/** Generated Open Graph image (FR-SEO-3). `v` versions the URL so a changed event gets a fresh cache entry. */
export const eventOgImagePath = (slug: string, updatedAt: string) =>
  `/e/${slug}/opengraph-image?v=${Date.parse(updatedAt) || 0}`;
/** Downloadable .ics calendar endpoint for an event (FR-CAL-1). */
export const eventIcsPath = (slug: string) => `/e/${slug}/ics`;
/** Submitter/admin preview of a pending or rejected event (FR-EVT-4). */
export const eventPreviewPath = (slug: string) => `/me/events/${slug}`;
/** Edit form (FR-SUB-8, issue #30). Until that lands the link 404s. */
export const eventEditPath = (slug: string) => `/me/events/${slug}/edit`;
