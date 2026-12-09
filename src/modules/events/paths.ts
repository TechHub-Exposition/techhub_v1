/** Event URLs in one place (UI-1, FR-EVT-4). */
export const eventPath = (slug: string) => `/e/${slug}`;
/** Downloadable .ics calendar endpoint for an event (FR-CAL-1). */
export const eventIcsPath = (slug: string) => `/e/${slug}/ics`;
/** Submitter/admin preview of a pending or rejected event (FR-EVT-4). */
export const eventPreviewPath = (slug: string) => `/me/events/${slug}`;
/** Edit form (FR-SUB-8, issue #30). Until that lands the link 404s. */
export const eventEditPath = (slug: string) => `/me/events/${slug}/edit`;
