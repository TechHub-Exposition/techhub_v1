"use server";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { createPageSchema, PAGE_LINK_KEYS, type ActionResult, type CreatePageInput } from "./schemas";

function mapPageError(rawMessage: string | undefined): string {
  const msg = rawMessage ?? "";
  if (msg) console.error("page action failed", msg);
  if (msg.includes("organiser_required")) return messages.organiser.errors.organiserRequired;
  if (msg.includes("reserved_handle")) return messages.errors.reservedHandle;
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
): Promise<ActionResult<{ handle: string; status: string }>> {
  const parsed = createPageSchema.safeParse(input);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path[0];
    return { ok: false, error: messages.errors.invalidInput, ...(typeof path === "string" ? { field: path } : {}) };
  }

  const { turnstileToken, links, contact_email, city, ...fields } = parsed.data;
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
    .select("handle, status")
    .single();
  if (error) return { ok: false, error: mapPageError(error.message) };

  return { ok: true, handle: data.handle, status: data.status };
}
