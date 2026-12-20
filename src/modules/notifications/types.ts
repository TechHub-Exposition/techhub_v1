/**
 * Shared, server-agnostic types: queries.ts (server-only) and notifications-list.tsx (client)
 * both need these, and neither may import the other's file directly - queries.ts starts with
 * `import "server-only"`, which fails the build the moment a "use client" file imports anything
 * from that module, even just a type or a constant (the whole file enters the client graph).
 */
export type NotificationRow = {
  id: number;
  kind: string;
  params: Record<string, unknown>;
  link: string | null;
  eventId: string | null;
  pageId: string | null;
  count: number;
  createdAt: string;
  readAt: string | null;
};

export const NOTIFICATION_FILTERS = ["all", "unread", "events", "replies", "pages"] as const;
export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number];
