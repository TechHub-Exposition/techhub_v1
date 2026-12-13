"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";

const reviewSeriesStorySchema = z
  .object({
    id: z.uuid(),
    approve: z.boolean(),
    reason: z.string().trim().max(500).optional(),
  })
  .refine((v) => v.approve || Boolean(v.reason), { message: "reason_required", path: ["reason"] });

export type ReviewSeriesStoryInput = z.input<typeof reviewSeriesStorySchema>;

/** FR-SER-4: approve or reject a pending past-edition story (admin only, enforced by the RPC). */
export async function reviewSeriesStoryAction(
  input: ReviewSeriesStoryInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = reviewSeriesStorySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues.some((i) => i.message === "reason_required")
        ? messages.admin.reasonRequired
        : messages.errors.invalidInput,
    };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: false, error: messages.errors.authRequired };

  const { data: row } = await supabase
    .from("series_editions")
    .select("page:pages(handle)")
    .eq("id", parsed.data.id)
    .maybeSingle();
  const { error } = await supabase.rpc("review_series_edition", {
    p_id: parsed.data.id,
    p_approve: parsed.data.approve,
    p_reason: parsed.data.reason || undefined,
  });
  if (error) {
    console.error("review_series_edition failed", error.message);
    if (error.message.includes("forbidden")) return { ok: false, error: messages.errors.forbidden };
    if (error.message.includes("not_found")) return { ok: false, error: messages.errors.notFound };
    return { ok: false, error: messages.errors.generic };
  }

  const handle = (row as { page: { handle: string } | null } | null)?.page?.handle;
  if (handle) revalidatePath(`/p/${handle}`);
  revalidatePath("/admin/stories");
  return { ok: true };
}
