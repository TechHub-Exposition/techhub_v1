"use server";
import type { z } from "zod";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { revalidatePublishedEvent } from "@/modules/events";
import {
  cancelTransferSchema,
  respondTransferSchema,
  startTransferSchema,
  type ActionResult,
  type CancelTransferInput,
  type RespondTransferInput,
  type StartTransferInput,
} from "./transfer-schemas";

/** Zod failure: generic message from en.ts plus the first offending field for the form. */
function invalid(error: z.ZodError): { ok: false; error: string; field?: string } {
  const path = error.issues[0]?.path[0];
  return {
    ok: false,
    error: messages.errors.invalidInput,
    ...(typeof path === "string" ? { field: path } : {}),
  };
}

function mapTransferError(rawMessage: string | undefined, details?: string | null): string {
  const msg = rawMessage ?? "";
  if (msg) console.error("transfer action failed", msg);
  if (msg.includes("forbidden")) return messages.errors.forbidden;
  if (msg.includes("rate_limited")) return messages.errors.rateLimited;
  if (msg.includes("transfer_already_open")) return messages.errors.transferAlreadyOpen;
  if (msg.includes("transfer_expired")) return messages.errors.transferExpired;
  if (msg.includes("transfer_not_open")) return messages.errors.transferNotOpen;
  if (msg.includes("invalid_recipient")) return messages.errors.invalidRecipient;
  if (msg.includes("owner_changed")) return messages.errors.notFound;
  // start_transfer raises not_found for a missing target too, not just a missing recipient
  // (detail = 'recipient' only on the recipient-lookup branch).
  if (msg.includes("not_found")) return details === "recipient" ? messages.errors.handleNotFound : messages.errors.notFound;
  if (msg.includes("row-level security")) return messages.errors.forbidden;
  return messages.errors.generic;
}

/* ------------------------------------------------------------------ */
/*  Start transfer (FR-SUB-11)                                        */
/* ------------------------------------------------------------------ */

export async function startTransferAction(input: StartTransferInput): Promise<ActionResult> {
  const parsed = startTransferSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("start_transfer", {
    p_target_type: parsed.data.targetType,
    p_target_id: parsed.data.targetId,
    p_to_handle: parsed.data.toHandle,
  });
  if (error) return { ok: false, error: mapTransferError(error.message, error.details) };

  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Cancel transfer (FR-SUB-11: the owner can cancel before acceptance) */
/* ------------------------------------------------------------------ */

export async function cancelTransferAction(input: CancelTransferInput): Promise<ActionResult> {
  const parsed = cancelTransferSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("cancel_transfer", { p_transfer_id: parsed.data.transferId });
  if (error) return { ok: false, error: mapTransferError(error.message) };

  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Respond to transfer (FR-SUB-11: accept or decline)                */
/* ------------------------------------------------------------------ */

export async function respondTransferAction(input: RespondTransferInput): Promise<ActionResult> {
  const parsed = respondTransferSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data: transfer, error: readError } = await supabase
    .from("ownership_transfers")
    .select("target_type, target_id, from_user")
    .eq("id", parsed.data.transferId)
    .maybeSingle();
  if (readError) return { ok: false, error: mapTransferError(readError.message) };

  const { error } = await supabase.rpc("respond_transfer", {
    p_transfer_id: parsed.data.transferId,
    p_accept: parsed.data.accept,
  });
  if (error) return { ok: false, error: mapTransferError(error.message) };

  if (parsed.data.accept && transfer) {
    await revalidateTransferTarget(
      supabase,
      transfer.target_type as "event" | "page",
      transfer.target_id,
      transfer.from_user,
      claims.claims.sub,
    );
  }

  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

/**
 * Best-effort cache refresh after an accepted transfer moves submitted_by or the page's owner row: the old and
 * new owner's /u/[handle] pages, and (for an event) its own /e/[slug] page, or (for a page) its
 * /p/[handle] page, all show who hosts it now.
 */
async function revalidateTransferTarget(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  targetType: "event" | "page",
  targetId: string,
  fromUserId: string | null,
  toUserId: string,
): Promise<void> {
  try {
    const [fromHandle, toHandle] = await Promise.all([
      fromUserId ? resolveHandle(supabase, "profiles", fromUserId) : Promise.resolve(undefined),
      resolveHandle(supabase, "profiles", toUserId),
    ]);
    const profileHandles = [fromHandle, toHandle].filter((h): h is string => Boolean(h));

    if (targetType === "event") {
      const { data } = await supabase.from("events").select("slug").eq("id", targetId).maybeSingle();
      revalidatePublishedEvent({ slug: data?.slug, profileHandles });
    } else {
      const { data } = await supabase.from("pages").select("handle").eq("id", targetId).maybeSingle();
      revalidatePublishedEvent({ pageHandle: data?.handle, profileHandles });
    }
  } catch (err) {
    console.error("transfer revalidation failed", err);
  }
}

async function resolveHandle(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  table: "profiles",
  id: string,
): Promise<string | undefined> {
  const { data } = await supabase.from(table).select("handle").eq("id", id).maybeSingle();
  return data?.handle ?? undefined;
}
