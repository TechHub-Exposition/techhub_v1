"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";

const addMemberSchema = z.object({
  pageId: z.uuid(),
  handle: z.string().trim().min(1).max(40),
  // FR-PAGE-7: owners add admins only; ownership moves through the two-step offer below.
  role: z.literal("admin"),
});

const removeMemberSchema = z.object({
  pageId: z.uuid(),
  userId: z.uuid(),
});

const startTransferSchema = z.object({
  pageId: z.uuid(),
  toHandle: z.string().trim().min(1).max(40),
});

export type PageMemberActionResult =
  | { ok: true }
  | { ok: false; error: string };

function mapMemberError(raw: string | undefined): string {
  const msg = raw ?? "";
  if (msg.includes("last_owner")) return messages.pageMembers.lastOwnerError;
  if (msg.includes("not_found")) return messages.pageMembers.memberNotFound;
  if (msg.includes("forbidden")) return messages.errors.forbidden;
  if (msg.includes("rate_limited")) return messages.pageMembers.rateLimited;
  return messages.errors.generic;
}

export async function addPageMemberAction(input: {
  pageId: string;
  handle: string;
  role: "admin";
}): Promise<PageMemberActionResult> {
  const parsed = addMemberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("add_page_member", {
    p_page_id: parsed.data.pageId,
    p_handle: parsed.data.handle,
    p_role: parsed.data.role,
  });
  if (error) return { ok: false, error: mapMemberError(error.message) };

  revalidatePath("/me/pages/[handle]/members", "page");
  return { ok: true };
}

export async function removePageMemberAction(input: {
  pageId: string;
  userId: string;
}): Promise<PageMemberActionResult> {
  const parsed = removeMemberSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("remove_page_member", {
    p_page_id: parsed.data.pageId,
    p_user_id: parsed.data.userId,
  });
  if (error) return { ok: false, error: mapMemberError(error.message) };

  revalidatePath("/me/pages/[handle]/members", "page");
  return { ok: true };
}

export async function startPageTransferAction(input: {
  pageId: string;
  toHandle: string;
}): Promise<PageMemberActionResult> {
  const parsed = startTransferSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { error } = await supabase.rpc("start_transfer", {
    p_target_type: "page",
    p_target_id: parsed.data.pageId,
    p_to_handle: parsed.data.toHandle,
  });
  if (error) return { ok: false, error: mapMemberError(error.message) };

  return { ok: true };
}
