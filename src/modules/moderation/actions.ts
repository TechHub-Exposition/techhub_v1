"use server";
import { revalidatePath } from "next/cache";
<<<<<<< HEAD
import { createUserClient } from "@/lib/supabase/server";
=======
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { revalidatePublishedEvent } from "@/modules/events";
>>>>>>> f6494409b55491995e52f87840183f70b408f070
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
<<<<<<< HEAD
import { revalidatePublishedEvent } from "@/modules/events";
import { messages } from "@/lib/messages/en";
=======
>>>>>>> f6494409b55491995e52f87840183f70b408f070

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

<<<<<<< HEAD
=======
function mapModerationError(rawMessage: string | undefined): string {
  const msg = rawMessage ?? "";
  if (msg) console.error("moderation rpc failed", msg);
  if (msg.includes("forbidden")) return messages.errors.forbidden;
  if (msg.includes("not_approved")) return messages.errors.notApproved;
  if (msg.includes("not_found")) return messages.errors.notFound;
  if (msg.includes("reason_required") || msg.includes("invalid_target_type")) {
    return messages.errors.invalidInput;
  }
  return messages.errors.generic;
}

>>>>>>> f6494409b55491995e52f87840183f70b408f070
/**
 * FR-VER-1, FR-VER-6, FR-VER-8: Admin-only verification toggle via `public.set_verified`.
 * Postgres enforces `private.require_admin()` and writes to `audit_log`.
 */
export async function setVerifiedAction(
  input: SetVerifiedInput,
): Promise<ActionResult<{ messageTemplate: VerificationMessageTemplate }>> {
  const parsed = setVerifiedSchema.safeParse(input);
  if (!parsed.success) {
<<<<<<< HEAD
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
=======
    return { ok: false, error: messages.errors.invalidInput };
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
<<<<<<< HEAD
    return { ok: false, error: "Authentication required" };
=======
    return { ok: false, error: messages.errors.authRequired };
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  }

  const { targetType, targetId, verified, reason, handle } = parsed.data;
  const { error } = await supabase.rpc("set_verified", {
    p_target_type: targetType,
    p_target_id: targetId,
    p_verified: verified,
    p_reason: reason,
  });

  if (error) {
<<<<<<< HEAD
    return { ok: false, error: messages.verification.dbError };
  }

  revalidatePublishedEvent({
    slug: handle && (targetType as string) === "event" ? handle : undefined,
    pageHandle: handle && (targetType as string) === "page" ? handle : undefined,
  });
  if (handle) {
    revalidatePath(targetType === "page" ? `/p/${handle}` : `/u/${handle}`);
=======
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
>>>>>>> f6494409b55491995e52f87840183f70b408f070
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
<<<<<<< HEAD
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
=======
    return { ok: false, error: messages.errors.invalidInput };
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
<<<<<<< HEAD
    return { ok: false, error: "Authentication required" };
=======
    return { ok: false, error: messages.errors.authRequired };
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  }

  const { eventId, reason, abuse, slug } = parsed.data;
  const { error } = await supabase.rpc("unpublish_event", {
    p_event_id: eventId,
    p_reason: reason,
    p_abuse: abuse,
  });

  if (error) {
<<<<<<< HEAD
    return { ok: false, error: messages.verification.dbError };
  }

  revalidatePublishedEvent({ slug });

=======
    return { ok: false, error: mapModerationError(error.message) };
  }

  revalidatePublishedEvent({ slug });
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  return { ok: true };
}

/**
<<<<<<< HEAD
 * FR-VER-6: Instant admin control to unpublish all upcoming approved events of an account or page.
=======
 * FR-VER-6: Instant admin control to unpublish all upcoming approved events of an account or page,
 * revalidating /, every affected /e/<slug>, and the host /p/<handle>.
>>>>>>> f6494409b55491995e52f87840183f70b408f070
 */
export async function unpublishAllAction(
  input: UnpublishAllInput,
): Promise<ActionResult<{ unpublishedCount: number }>> {
  const parsed = unpublishAllSchema.safeParse(input);
  if (!parsed.success) {
<<<<<<< HEAD
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
=======
    return { ok: false, error: messages.errors.invalidInput };
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
<<<<<<< HEAD
    return { ok: false, error: "Authentication required" };
  }

  const { targetType, targetId, reason } = parsed.data;
=======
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

>>>>>>> f6494409b55491995e52f87840183f70b408f070
  const { data, error } = await supabase.rpc("unpublish_all", {
    p_target_type: targetType,
    p_target_id: targetId,
    p_reason: reason,
  });

  if (error) {
<<<<<<< HEAD
    return { ok: false, error: messages.verification.dbError };
  }

  revalidatePublishedEvent();
=======
    return { ok: false, error: mapModerationError(error.message) };
  }

  const slugs = ((eventsRes.data ?? []) as { slug: string }[]).map((r) => r.slug);
  const pageHandle = (pageRes.data as { handle: string } | null)?.handle;
  revalidatePublishedEvent({ slugs, pageHandle });

>>>>>>> f6494409b55491995e52f87840183f70b408f070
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
<<<<<<< HEAD
    return { ok: false, error: "Authentication required" };
=======
    return { ok: false, error: messages.errors.authRequired };
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  }

  const { data, error } = await supabase.rpc("published_without_review", {
    p_days: days,
  });

  if (error) {
<<<<<<< HEAD
    return { ok: false, error: messages.verification.dbError };
=======
    return { ok: false, error: mapModerationError(error.message) };
>>>>>>> f6494409b55491995e52f87840183f70b408f070
  }

  return { ok: true, items: (data ?? []) as PublishedWithoutReviewRow[] };
}
