"use server";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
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
import { revalidatePublishedEvent } from "@/modules/events";
import { messages } from "@/lib/messages/en";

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

/**
 * FR-VER-1, FR-VER-6, FR-VER-8: Admin-only verification toggle via `public.set_verified`.
 * Postgres enforces `private.require_admin()` and writes to `audit_log`.
 */
export async function setVerifiedAction(
  input: SetVerifiedInput,
): Promise<ActionResult<{ messageTemplate: VerificationMessageTemplate }>> {
  const parsed = setVerifiedSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: "Authentication required" };
  }

  const { targetType, targetId, verified, reason, handle } = parsed.data;
  const { error } = await supabase.rpc("set_verified", {
    p_target_type: targetType,
    p_target_id: targetId,
    p_verified: verified,
    p_reason: reason,
  });

  if (error) {
    return { ok: false, error: messages.verification.dbError };
  }

  revalidatePublishedEvent({
    slug: handle ? (targetType === "event" ? handle : undefined) : undefined,
    pageHandle: handle ? (targetType === "page" ? handle : undefined) : undefined,
  });
  if (handle) {
    revalidatePath(targetType === "page" ? `/p/${handle}` : `/u/${handle}`);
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
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: "Authentication required" };
  }

  const { eventId, reason, abuse, slug } = parsed.data;
  const { error } = await supabase.rpc("unpublish_event", {
    p_event_id: eventId,
    p_reason: reason,
    p_abuse: abuse,
  });

  if (error) {
    return { ok: false, error: messages.verification.dbError };
  }

  revalidatePublishedEvent({ slug });

  return { ok: true };
}

/**
 * FR-VER-6: Instant admin control to unpublish all upcoming approved events of an account or page.
 */
export async function unpublishAllAction(
  input: UnpublishAllInput,
): Promise<ActionResult<{ unpublishedCount: number }>> {
  const parsed = unpublishAllSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: "Authentication required" };
  }

  const { targetType, targetId, reason } = parsed.data;
  const { data, error } = await supabase.rpc("unpublish_all", {
    p_target_type: targetType,
    p_target_id: targetId,
    p_reason: reason,
  });

  if (error) {
    return { ok: false, error: messages.verification.dbError };
  }

  revalidatePublishedEvent();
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
    return { ok: false, error: "Authentication required" };
  }

  const { data, error } = await supabase.rpc("published_without_review", {
    p_days: days,
  });

  if (error) {
    return { ok: false, error: messages.verification.dbError };
  }

  return { ok: true, items: (data ?? []) as PublishedWithoutReviewRow[] };
}
