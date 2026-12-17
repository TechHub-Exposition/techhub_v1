"use server";
import { revalidatePath } from "next/cache";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import {
  createPageSchema,
  PAGE_LINK_KEYS,
  updatePageSchema,
  type ActionResult,
  type CreatePageInput,
  type UpdatePageInput,
} from "./schemas";

function mapPageError(rawMessage: string | undefined): string {
  const msg = rawMessage ?? "";
  if (msg) console.error("page action failed", msg);
  if (msg.includes("organiser_required")) return messages.organiser.errors.organiserRequired;
  if (msg.includes("reserved_handle")) return messages.errors.reservedHandle;
  if (msg.includes("invalid_page_edit")) return messages.errors.invalidInput;
  if (msg.includes("duplicate key") || msg.includes("pages_handle_key")) return messages.errors.handleTaken;
  if (msg.includes("rate_limited")) return messages.errors.rateLimited;
  if (msg.includes("forbidden")) return messages.errors.forbidden;
  if (msg.includes("row-level security")) return messages.errors.forbidden;
  return messages.errors.generic;
}

/* ------------------------------------------------------------------ */
/*  Create page (FR-PAGE-2)                                           */
/* ------------------------------------------------------------------ */

export async function createPageAction(
  input: CreatePageInput,
): Promise<ActionResult<{ handle: string; status: string; failedAdmins: string[] }>> {
  const parsed = createPageSchema.safeParse(input);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path[0];
    return { ok: false, error: messages.errors.invalidInput, ...(typeof path === "string" ? { field: path } : {}) };
  }

  const { turnstileToken, links, contact_email, city, admins, ...fields } = parsed.data;
  if (!(await verifyTurnstileToken(turnstileToken))) {
    return { ok: false, error: messages.errors.turnstileFailed };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const cleanLinks = Object.fromEntries(
    PAGE_LINK_KEYS.map((key) => [key, links?.[key]]).filter(([, v]) => Boolean(v)),
  );

  const { data, error } = await supabase
    .from("pages")
    .insert({
      ...fields,
      links: cleanLinks,
      contact_email: contact_email || null,
      city: city || null,
    })
    .select("id, handle, status")
    .single();
  if (error) return { ok: false, error: mapPageError(error.message) };

  // FR-PAGE-7: optional admins. The creator is the owner now, so add_page_member's owner check
  // passes; a handle that fails (unknown, deleted, the creator) is reported, not fatal: the page
  // exists and the owner can retry from Manage members.
  const failedAdmins: string[] = [];
  for (const handle of new Set(admins ?? [])) {
    const { error: memberError } = await supabase.rpc("add_page_member", {
      p_page_id: data.id,
      p_handle: handle,
      p_role: "admin",
    });
    if (memberError) {
      console.error("add admin on page create failed", memberError.message);
      failedAdmins.push(handle);
    }
  }

  return { ok: true, handle: data.handle, status: data.status, failedAdmins };
}

/* ------------------------------------------------------------------ */
/*  Edit page (FR-PAGE-3, FR-PAGE-4)                                  */
/* ------------------------------------------------------------------ */

/**
 * Owners and Techhub admins edit a page. RLS (pages_update: is_page_owner or is_admin) and the
 * column grants are the real check. On an approved page, pages_before_update keeps the live name,
 * handle, logo, type, links and contact email and stores an owner's changes to them as a proposal
 * for admin review; the page stays public meanwhile (FR-PAGE-3, 20261218000000).
 */
export async function updatePageAction(
  input: UpdatePageInput,
): Promise<ActionResult<{ handle: string; status: "pending" | "approved" | "rejected"; proposalPending: boolean }>> {
  const parsed = updatePageSchema.safeParse(input);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path[0];
    return { ok: false, error: messages.errors.invalidInput, ...(typeof path === "string" ? { field: path } : {}) };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { pageId, links, contact_email, city, logo_path, banner_path, ...fields } = parsed.data;
  const { data: current, error: readError } = await supabase
    .from("pages")
    .select("handle, logo_path")
    .eq("id", pageId)
    .maybeSingle();
  if (readError) return { ok: false, error: mapPageError(readError.message) };
  if (!current) return { ok: false, error: messages.errors.forbidden };
  // FR-PAGE-2: a logo is required. Pages seeded without one may stay without until one is added.
  if (!logo_path && current.logo_path) {
    return { ok: false, error: messages.pageCreate.logoRequired, field: "logo_path" };
  }

  const cleanLinks = Object.fromEntries(
    PAGE_LINK_KEYS.map((key) => [key, links?.[key]]).filter(([, v]) => Boolean(v)),
  );

  const { data, error } = await supabase
    .from("pages")
    .update({
      ...fields,
      links: cleanLinks,
      contact_email: contact_email || null,
      city: city || null,
      logo_path: logo_path || null,
      banner_path: banner_path || null,
    })
    .eq("id", pageId)
    .select("handle, status")
    .maybeSingle();
  if (error) return { ok: false, error: mapPageError(error.message) };
  // RLS hides the row from a caller who may read but not update it (a page admin).
  if (!data) return { ok: false, error: messages.errors.forbidden };

  // The public profile and the directory are ISR-cached (rule 7): drop the old copies now.
  for (const handle of new Set([current.handle, data.handle])) revalidatePath(`/p/${handle}`);
  revalidatePath("/pages");
  revalidatePath("/sitemaps/[name]", "page");
  revalidatePath("/me/pages");

  const { data: review } = await supabase.from("page_review").select("proposed").eq("page_id", pageId).maybeSingle();
  const proposalPending = Boolean((review as { proposed: unknown } | null)?.proposed);

  return {
    ok: true,
    handle: data.handle,
    status: data.status as "pending" | "approved" | "rejected",
    proposalPending,
  };
}
