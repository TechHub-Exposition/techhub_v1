"use server";
import { revalidatePath } from "next/cache";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { revalidatePublishedEvent } from "@/modules/events";
import { getPublicProfile } from "@/modules/identity";
import {
  adminFindPageSchema,
  adminReassignPageOwnerSchema,
  adminTransferSchema,
  type AdminFindPageInput,
  type AdminReassignPageOwnerInput,
  type AdminTransferInput,
} from "./transfer";
import {
  buildVerificationMessage,
  setVerifiedSchema,
  unpublishAllSchema,
  unpublishEventSchema,
  type SetVerifiedInput,
  type UnpublishAllInput,
  type UnpublishEventInput,
  type VerificationMessageTemplate,
} from "./verification";
import {
  approveEventSchema,
  approvePageEditSchema,
  approvePageSchema,
  getAdminNoteSchema,
  getSubmitterContactSchema,
  linkPageInstitutionSchema,
  mergePageSchema,
  rejectEventSchema,
  rejectPageEditSchema,
  rejectPageSchema,
  revertEventEditSchema,
  setAdminNoteSchema,
  type ApproveEventInput,
  type ApprovePageInput,
  type AuditLogRow,
  type EventQueueItem,
  type GetAdminNoteInput,
  type GetSubmitterContactInput,
  type LinkPageInstitutionInput,
  type MergePageInput,
  type PageQueueItem,
  type RejectEventInput,
  type RejectPageInput,
  type RevertEventEditInput,
  type SetAdminNoteInput,
  type RejectPageEditInput,
} from "./queue";

export type ActionResult<T = void> =
  | (T extends void ? { ok: true } : { ok: true } & T)
  | { ok: false; error: string };

export type PublishedWithoutReviewRow = {
  audit_id: number;
  at: string;
  action: string;
  actor_id: string | null;
  event_id: string;
  slug: string;
  title: string;
  status: string;
  registration_url: string | null;
  trusted: boolean;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

function mapModerationError(rawMessage: string | undefined): string {
  const msg = rawMessage ?? "";
  if (msg) console.error("moderation rpc failed", msg);
  if (msg.includes("forbidden")) return messages.errors.forbidden;
  if (msg.includes("not_approved")) return messages.errors.notApproved;
  if (msg.includes("not_found")) return messages.errors.notFound;
  if (msg.includes("nothing_to_revert")) return messages.admin.nothingToRevert;
  if (msg.includes("not_owner")) return messages.admin.reassignNotOwner;
  if (msg.includes("no_proposal")) return messages.admin.noPageEdit;
  if (msg.includes("pages_handle_key") || msg.includes("duplicate key")) return messages.errors.handleTaken;
  if (msg.includes("invalid_recipient")) return messages.admin.reassignAlreadyOwner;
  if (msg.includes("reason_required") || msg.includes("invalid_target_type")) {
    return messages.errors.invalidInput;
  }
  return messages.errors.generic;
}

/**
 * FR-VER-1, FR-VER-6, FR-VER-8: Admin-only verification toggle via `public.set_verified`.
 * Postgres enforces `private.require_admin()` and writes to `audit_log`.
 */
export async function setVerifiedAction(
  input: SetVerifiedInput,
): Promise<ActionResult<{ messageTemplate: VerificationMessageTemplate }>> {
  const parsed = setVerifiedSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: messages.errors.invalidInput };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { targetType, targetId, verified, reason, handle } = parsed.data;
  const { error } = await supabase.rpc("set_verified", {
    p_target_type: targetType,
    p_target_id: targetId,
    p_verified: verified,
    p_reason: reason,
  });

  if (error) {
    return { ok: false, error: mapModerationError(error.message) };
  }

  // Collect affected event slugs to revalidate their individual pages
  const filterCol = targetType === "profile" ? "submitted_by" : "host_page_id";
  const { data: eventsData } = await supabase
    .from("events")
    .select("slug")
    .eq("status", "approved")
    .eq(filterCol, targetId);

  const slugs = (eventsData as { slug: string }[] ?? []).map((r) => r.slug);

  revalidatePublishedEvent({
    slugs,
    pageHandle: targetType === "page" ? handle : undefined,
  });
  if (targetType === "profile" && handle) {
    revalidatePath(`/u/${handle}`);
  }

  return {
    ok: true,
    messageTemplate: buildVerificationMessage({
      targetType,
      displayName: handle ?? targetId,
      verified,
    }),
  };
}

/**
 * FR-VER-6: Instant admin control to unpublish a single event back to pending (with reason).
 */
export async function unpublishEventAction(
  input: UnpublishEventInput,
): Promise<ActionResult> {
  const parsed = unpublishEventSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: messages.errors.invalidInput };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { eventId, reason, abuse, slug } = parsed.data;
  const { error } = await supabase.rpc("unpublish_event", {
    p_event_id: eventId,
    p_reason: reason,
    p_abuse: abuse,
  });

  if (error) {
    return { ok: false, error: mapModerationError(error.message) };
  }

  revalidatePublishedEvent({ slug });
  return { ok: true };
}

/**
 * FR-VER-6: Instant admin control to unpublish all upcoming approved events of an account or page,
 * revalidating /, every affected /e/<slug>, and the host /p/<handle>.
 */
export async function unpublishAllAction(
  input: UnpublishAllInput,
): Promise<ActionResult<{ unpublishedCount: number }>> {
  const parsed = unpublishAllSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: messages.errors.invalidInput };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { targetType, targetId, reason } = parsed.data;

  // Collect affected slugs (and page handle) before unpublish_all flips them to pending.
  const filterCol = targetType === "profile" ? "submitted_by" : "host_page_id";
  const [eventsRes, pageRes] = await Promise.all([
    supabase
      .from("events")
      .select("slug")
      .eq("status", "approved")
      .gt("ends_at", new Date().toISOString())
      .eq(filterCol, targetId),
    targetType === "page"
      ? supabase.from("pages").select("handle").eq("id", targetId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (eventsRes.error) {
    console.error("unpublishAll pre-query failed", eventsRes.error);
  }

  const { data, error } = await supabase.rpc("unpublish_all", {
    p_target_type: targetType,
    p_target_id: targetId,
    p_reason: reason,
  });

  if (error) {
    return { ok: false, error: mapModerationError(error.message) };
  }

  const slugs = ((eventsRes.data ?? []) as { slug: string }[]).map((r) => r.slug);
  const pageHandle = (pageRes.data as { handle: string } | null)?.handle;
  revalidatePublishedEvent({ slugs, pageHandle });

  return { ok: true, unpublishedCount: typeof data === "number" ? data : 0 };
}

/**
 * FR-VER-5 / FR-ADM-11: Post-publish audit list of auto-published events and unreviewed edits.
 */
export async function listPublishedWithoutReview(
  days = 14,
): Promise<ActionResult<{ items: PublishedWithoutReviewRow[] }>> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data, error } = await supabase.rpc("published_without_review", {
    p_days: days,
  });

  if (error) {
    return { ok: false, error: mapModerationError(error.message) };
  }

  return { ok: true, items: (data ?? []) as PublishedWithoutReviewRow[] };
}

// --- Admin approval queue (FR-ADM-1..7) -----------------------------------------------------

type EventRow = {
  id: string;
  slug: string;
  type: string;
  subtype: string | null;
  title: string;
  summary: string;
  description_md: string | null;
  starts_at: string;
  ends_at: string;
  mode: string;
  venue_name: string | null;
  address: string | null;
  city: string | null;
  online_url: string | null;
  registration_url: string | null;
  registration_mode: string;
  photo_album_url: string | null;
  social_links: Record<string, string> | null;
  price_lkr: number | null;
  capacity: number | null;
  tags: string[];
  details: Record<string, unknown>;
  cover_path: string | null;
  created_at: string;
};

function mapEventQueueRow(row: {
  event: EventRow;
  submitter_handle: string | null;
  host_page_name: string | null;
  host_institution_name: string | null;
  submitter_note: string | null;
  is_resubmission: boolean;
  possible_duplicate: boolean;
  previous_snapshot: Record<string, unknown> | null;
}): EventQueueItem {
  const e = row.event;
  return {
    id: e.id,
    slug: e.slug,
    type: e.type,
    subtype: e.subtype,
    title: e.title,
    summary: e.summary,
    descriptionMd: e.description_md,
    startsAt: e.starts_at,
    endsAt: e.ends_at,
    mode: e.mode,
    venueName: e.venue_name,
    address: e.address,
    city: e.city,
    onlineUrl: e.online_url,
    registrationUrl: e.registration_url,
    registrationMode: e.registration_mode,
    photoAlbumUrl: e.photo_album_url,
    socialLinks: e.social_links ?? {},
    priceLkr: e.price_lkr,
    capacity: e.capacity,
    tags: e.tags,
    details: e.details,
    coverPath: e.cover_path,
    createdAt: e.created_at,
    submitterHandle: row.submitter_handle,
    hostPageName: row.host_page_name,
    hostInstitutionName: row.host_institution_name,
    submitterNote: row.submitter_note,
    isResubmission: row.is_resubmission,
    possibleDuplicate: row.possible_duplicate,
    previousSnapshot: row.previous_snapshot,
  };
}

/** FR-ADM-2, -6: the pending-events queue, oldest first, with the review checklist's inputs. */
export async function listPendingEvents(): Promise<ActionResult<{ items: EventQueueItem[]; total: number | null }>> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data, error, count } = await supabase.rpc("admin_list_events", { p_status: "pending" }, { count: "exact" });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  return { ok: true, total: count, items: ((data ?? []) as Parameters<typeof mapEventQueueRow>[0][]).map(mapEventQueueRow) };
}

/** DR-7: the admin-only note. Reading it is admin-only at the DB (get_admin_note). */
export async function getAdminNoteAction(input: GetAdminNoteInput): Promise<ActionResult<{ note: string | null }>> {
  const parsed = getAdminNoteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data, error } = await supabase.rpc("get_admin_note", { p_event_id: parsed.data.eventId });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  return { ok: true, note: (data as string | null) ?? null };
}

/** DR-7: sets the admin-only note; set_admin_note audits the change. */
export async function setAdminNoteAction(input: SetAdminNoteInput): Promise<ActionResult> {
  const parsed = setAdminNoteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("set_admin_note", { p_event_id: parsed.data.eventId, p_note: parsed.data.note });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  return { ok: true };
}

/** FR-ADM-3: approve a pending event; publishing revalidates / and the event page. */
export async function approveEventAction(input: ApproveEventInput): Promise<ActionResult> {
  const parsed = approveEventSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data: eventData } = await supabase
    .from("events")
    .select("slug, host_page_id, submitted_by")
    .eq("id", parsed.data.eventId)
    .maybeSingle();
  const event = eventData as { slug: string; host_page_id: string | null; submitted_by: string | null } | null;
  const { error } = await supabase.rpc("approve_event", { p_event_id: parsed.data.eventId });
  if (error) return { ok: false, error: mapModerationError(error.message) };

  // FR-ADM-3: revalidate /, the event page, the host page, and the submitter's profile (which
  // lists their approved events and the "Hosted N events" badge).
  const [hostPage, submitter] = await Promise.all([
    event?.host_page_id
      ? supabase.from("pages").select("handle").eq("id", event.host_page_id).maybeSingle()
      : Promise.resolve({ data: null }),
    event?.submitted_by
      ? supabase.from("profiles").select("handle").eq("id", event.submitted_by).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  revalidatePublishedEvent({
    slug: event?.slug,
    pageHandle: (hostPage.data as { handle: string } | null)?.handle,
    profileHandle: (submitter.data as { handle: string } | null)?.handle,
  });
  return { ok: true };
}

/** FR-ADM-3: reject a pending event with a required reason. */
export async function rejectEventAction(input: RejectEventInput): Promise<ActionResult> {
  const parsed = rejectEventSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("reject_event", {
    p_event_id: parsed.data.eventId,
    p_reason: parsed.data.reason,
  });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  return { ok: true };
}

function mapPageQueueRow(row: {
  page: {
    id: string;
    handle: string;
    name: string;
    type: string;
    description: string;
    status: string;
    institution_id: string | null;
    created_at: string;
    logo_path: string | null;
    links: Record<string, string> | null;
    contact_email: string | null;
  };
  owner_handle: string | null;
  proposed?: Record<string, unknown> | null;
  proposed_at?: string | null;
}): PageQueueItem {
  const p = row.page;
  return {
    id: p.id,
    handle: p.handle,
    name: p.name,
    type: p.type,
    description: p.description,
    status: p.status,
    ownerHandle: row.owner_handle,
    institutionId: p.institution_id,
    createdAt: p.created_at,
    logoPath: p.logo_path,
    links: p.links ?? {},
    contactEmail: p.contact_email,
    proposed: row.proposed ?? null,
    proposedAt: row.proposed_at ?? null,
  };
}

/** FR-ADM-5: pages awaiting approval (or another status, for the pages admin list). */
export async function listPendingPages(
  status: string | null = "pending",
): Promise<ActionResult<{ items: PageQueueItem[] }>> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data, error } = await supabase.rpc("admin_list_pages", { p_status: status });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  return { ok: true, items: ((data ?? []) as Parameters<typeof mapPageQueueRow>[0][]).map(mapPageQueueRow) };
}

/** FR-ADM-5: approve a pending page. */
export async function approvePageAction(input: ApprovePageInput): Promise<ActionResult> {
  const parsed = approvePageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data: page } = await supabase.from("pages").select("handle").eq("id", parsed.data.pageId).maybeSingle();
  const { error } = await supabase.rpc("approve_page", { p_page_id: parsed.data.pageId });
  if (error) return { ok: false, error: mapModerationError(error.message) };

  const handle = (page as { handle: string } | null)?.handle;
  if (handle) revalidatePath(`/p/${handle}`);
  return { ok: true };
}

/** FR-ADM-5: reject a pending page with a required reason. */
export async function rejectPageAction(input: RejectPageInput): Promise<ActionResult> {
  const parsed = rejectPageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("reject_page", {
    p_page_id: parsed.data.pageId,
    p_reason: parsed.data.reason,
  });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  return { ok: true };
}

/** FR-PAGE-3: apply an owner's proposed edit to an approved page (it stayed live meanwhile). */
export async function approvePageEditAction(input: ApprovePageInput): Promise<ActionResult> {
  const parsed = approvePageEditSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data: before } = await supabase.from("pages").select("handle").eq("id", parsed.data.pageId).maybeSingle();
  const { error } = await supabase.rpc("approve_page_edit", { p_page_id: parsed.data.pageId });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  const { data: after } = await supabase.from("pages").select("handle").eq("id", parsed.data.pageId).maybeSingle();

  // A handle change moves the page, so both public paths and the directory drop their copies.
  for (const row of [before, after]) {
    const handle = (row as { handle: string } | null)?.handle;
    if (handle) revalidatePath(`/p/${handle}`);
  }
  revalidatePath("/pages");
  revalidatePath("/sitemaps/[name]", "page");
  return { ok: true };
}

/** FR-PAGE-3: drop an owner's proposed edit with a reason the owner sees on the edit form. */
export async function rejectPageEditAction(input: RejectPageEditInput): Promise<ActionResult> {
  const parsed = rejectPageEditSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("reject_page_edit", {
    p_page_id: parsed.data.pageId,
    p_reason: parsed.data.reason,
  });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  return { ok: true };
}

/** FR-ADM-5: merge page A into page B; moves A's events and followers, redirects /p/a to /p/b. */
export async function mergePageAction(input: MergePageInput): Promise<ActionResult> {
  const parsed = mergePageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data: pages } = await supabase
    .from("pages")
    .select("id, handle")
    .in("id", [parsed.data.fromId, parsed.data.toId]);
  const { error } = await supabase.rpc("merge_page", { p_from: parsed.data.fromId, p_to: parsed.data.toId });
  if (error) return { ok: false, error: mapModerationError(error.message) };

  for (const p of (pages as { id: string; handle: string }[] | null) ?? []) {
    revalidatePath(`/p/${p.handle}`);
  }
  return { ok: true };
}

/** FR-ADM-5: link (or clear) a page's claimed host institution. */
export async function linkPageInstitutionAction(input: LinkPageInstitutionInput): Promise<ActionResult> {
  const parsed = linkPageInstitutionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("link_page_institution", {
    p_page_id: parsed.data.pageId,
    p_institution_id: parsed.data.institutionId,
  });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  return { ok: true };
}

// --- Audit log, revert, submitter contact (FR-ADM-8, -11, -12) -----------------------------------

/** FR-ADM-11: revert the single audit row's changed columns back to their "before" values. */
export async function revertEventEditAction(input: RevertEventEditInput): Promise<ActionResult> {
  const parsed = revertEventEditSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("revert_event_edit", { p_audit_id: parsed.data.auditId });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  revalidatePublishedEvent({ slug: parsed.data.slug });
  return { ok: true };
}

/** FR-ADM-12: the submitter's login email, via the admin-only, self-auditing RPC. */
export async function getSubmitterContactAction(
  input: GetSubmitterContactInput,
): Promise<ActionResult<{ email: string | null }>> {
  const parsed = getSubmitterContactSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data, error } = await supabase.rpc("get_submitter_contact", { p_event_id: parsed.data.eventId });
  if (error) return { ok: false, error: mapModerationError(error.message) };
  return { ok: true, email: (data as string | null) ?? null };
}

/** FR-ADM-8: the audit log, newest first. audit_log's own RLS already restricts reads to admins. */
export async function listAuditLog(limit = 100): Promise<ActionResult<{ items: AuditLogRow[] }>> {
  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data, error } = await supabase
    .from("audit_log")
    .select("id, at, actor_id, action, target_table, target_id, reason, before, after")
    .order("at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 500));
  if (error) return { ok: false, error: mapModerationError(error.message) };

  const rows = (data ?? []) as {
    id: number;
    at: string;
    actor_id: string | null;
    action: string;
    target_table: string;
    target_id: string | null;
    reason: string | null;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
  }[];

  // audit_log.actor_id has no FK to profiles (rows must outlive deleted accounts), so PostgREST
  // can't embed it - look up the handles that are still around separately.
  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((id): id is string => id !== null))];
  const handleById = new Map<string, string>();
  if (actorIds.length > 0) {
    const { data: profiles } = await supabase.from("profiles").select("id, handle").in("id", actorIds);
    for (const p of (profiles ?? []) as { id: string; handle: string }[]) handleById.set(p.id, p.handle);
  }

  const items: AuditLogRow[] = rows.map((row) => ({
    id: row.id,
    at: row.at,
    actorHandle: row.actor_id ? handleById.get(row.actor_id) ?? null : null,
    action: row.action,
    targetTable: row.target_table,
    targetId: row.target_id,
    reason: row.reason,
    before: row.before,
    after: row.after,
  }));
  return { ok: true, items };
}

/* ------------------------------------------------------------------ */
/*  Assisted transfer (FR-SUB-12, #32): owner unreachable, admin-moved */
/* ------------------------------------------------------------------ */

export async function adminTransferAction(input: AdminTransferInput): Promise<ActionResult> {
  const parsed = adminTransferSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const key = parsed.data.targetKey.trim();
  const recipient = await getPublicProfile(parsed.data.toHandle);
  if (!recipient) return { ok: false, error: messages.errors.handleNotFound };

  // Resolve the key to an id and its public path. The previous owner is read afterwards from the
  // ownership_transfers row admin_transfer writes (admins can read it): page ownership lives in
  // page_members (FR-PAGE-7), which this action doesn't need to read.
  let target: { id: string; slug?: string; pageHandle?: string };
  if (parsed.data.targetType === "event") {
    const { data } = await supabase.from("events").select("id, slug").eq("slug", key).maybeSingle();
    if (!data) return { ok: false, error: messages.errors.notFound };
    target = { id: data.id, slug: data.slug };
  } else {
    const { data } = await supabase.from("pages").select("id, handle").eq("handle", key.toLowerCase()).maybeSingle();
    if (!data) return { ok: false, error: messages.errors.notFound };
    target = { id: data.id, pageHandle: data.handle };
  }

  const { data: transferId, error } = await supabase.rpc("admin_transfer", {
    p_target_type: parsed.data.targetType,
    p_target_id: target.id,
    p_to_user: recipient.id,
    p_reason: parsed.data.reason,
  });
  if (error) return { ok: false, error: mapModerationError(error.message) };

  const { data: transfer } = await supabase
    .from("ownership_transfers")
    .select("from_user")
    .eq("id", transferId as string)
    .maybeSingle();
  const previousOwnerHandle = await handleForProfile(supabase, transfer?.from_user ?? null);

  revalidatePublishedEvent({
    ...(target.slug ? { slug: target.slug } : { pageHandle: target.pageHandle }),
    profileHandles: [recipient.handle, previousOwnerHandle].filter((h): h is string => h !== null),
  });

  return { ok: true };
}

export type AdminPageOwners = {
  id: string;
  handle: string;
  name: string;
  members: { userId: string; handle: string | null; displayName: string | null; role: "owner" | "admin" }[];
};

/**
 * FR-PAGE-12: load a page and its members by handle so an admin can pick the owner to replace.
 * pages_read and list_page_members both allow site admins, so this needs no extra grant.
 */
export async function adminFindPageOwnersAction(
  input: AdminFindPageInput,
): Promise<ActionResult<{ page: AdminPageOwners }>> {
  const parsed = adminFindPageSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const handle = parsed.data.handle.replace(/^@/, "").toLowerCase();
  const { data: page } = await supabase.from("pages").select("id, handle, name").eq("handle", handle).maybeSingle();
  if (!page) return { ok: false, error: messages.errors.notFound };

  const { data: members, error } = await supabase.rpc("list_page_members", { p_page_id: page.id });
  if (error || !Array.isArray(members)) return { ok: false, error: mapModerationError(error?.message) };

  return {
    ok: true,
    page: {
      id: page.id,
      handle: page.handle,
      name: page.name,
      members: members.map((row) => ({
        userId: row.user_id,
        handle: row.handle,
        displayName: row.display_name,
        role: row.role === "owner" ? "owner" : "admin",
      })),
    },
  };
}

/**
 * FR-PAGE-12: replace one named owner of a page when a committee left without handing over.
 * public.admin_reassign_page_owner checks admin, that fromUserId is an owner and the reason, adds the
 * new owner before removing the old one, clears verification and writes audit_log.
 */
export async function adminReassignPageOwnerAction(input: AdminReassignPageOwnerInput): Promise<ActionResult> {
  const parsed = adminReassignPageOwnerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const recipient = await getPublicProfile(parsed.data.toHandle);
  if (!recipient) return { ok: false, error: messages.errors.handleNotFound };

  const { error } = await supabase.rpc("admin_reassign_page_owner", {
    p_page_id: parsed.data.pageId,
    p_from_user: parsed.data.fromUserId,
    p_to_user: recipient.id,
    p_reason: parsed.data.reason,
  });
  if (error) return { ok: false, error: mapModerationError(error.message) };

  const [{ data: page }, previousOwnerHandle] = await Promise.all([
    supabase.from("pages").select("handle").eq("id", parsed.data.pageId).maybeSingle(),
    handleForProfile(supabase, parsed.data.fromUserId),
  ]);
  revalidatePublishedEvent({
    pageHandle: page?.handle,
    profileHandles: [recipient.handle, previousOwnerHandle].filter((h): h is string => h !== null),
  });
  revalidatePath("/admin/pages");
  return { ok: true };
}

/** The previous owner's handle, so their /u/<handle> is revalidated too (should-fix, #32 review). */
async function handleForProfile(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  profileId: string | null,
): Promise<string | null> {
  if (!profileId) return null;
  const { data } = await supabase.from("profiles").select("handle").eq("id", profileId).maybeSingle();
  return (data as { handle: string } | null)?.handle ?? null;
}
