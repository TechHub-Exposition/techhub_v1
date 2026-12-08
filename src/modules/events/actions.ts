"use server";

import type { z } from "zod";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { verifyTurnstileToken } from "@/lib/turnstile";
import {
  needsPublicRevalidation,
  publishedOnInsert,
  publishedWithoutReview,
} from "./lifecycle";
import { revalidatePublishedEvent } from "./revalidation";
import {
  cancelEventSchema,
  editEventSchema,
  submitEventSchema,
  type CancelEventInput,
  type EditEventInput,
  type PersonInput,
  type ScheduleItemInput,
  type SubmitEventInput,
  type ActionResult,
} from "./schemas";

/** Zod failure: generic message from en.ts plus the first offending field for the form. */
function invalid(error: z.ZodError): { ok: false; error: string; field?: string } {
  const path = error.issues[0]?.path[0];
  return {
    ok: false,
    error: messages.errors.invalidInput,
    ...(typeof path === "string" ? { field: path } : {}),
  };
}

function mapEventError(rawMessage: string | undefined): string {
  const msg = rawMessage ?? "";
  if (msg) console.error("event action failed", msg);
  if (msg.includes("forbidden")) return messages.errors.forbidden;
  if (msg.includes("rate_limited")) return messages.errors.rateLimited;
  if (msg.includes("not_found")) return messages.errors.notFound;
  if (msg.includes("not_cancellable")) return messages.errors.notCancellable;
  if (msg.includes("row-level security")) return messages.errors.forbidden;
  return messages.errors.generic;
}

/**
 * Revalidation is best effort: the write already committed, and the hourly ISR refresh is the
 * fallback. A failed cache write must not tell the submitter their event was not saved.
 */
function revalidateSafely(params: Parameters<typeof revalidatePublishedEvent>[0]): void {
  try {
    revalidatePublishedEvent(params);
  } catch (err) {
    console.error("event revalidation failed", err);
  }
}

/* ------------------------------------------------------------------ */
/*  Submit event (FR-VER-2: auto-publish revalidation)                */
/* ------------------------------------------------------------------ */

export async function submitEventAction(
  input: SubmitEventInput,
): Promise<
  ActionResult<{ slug: string; status: string; autoApproved: boolean; sectionsWarning?: boolean }>
> {
  const parsed = submitEventSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  // FR-SUB-4: verified before anything is written, and never sent to the DB as an event field.
  // submitter_note, people and schedule are written separately after the event has an id.
  const { turnstileToken, submitter_note, people, schedule, ...fields } = parsed.data;
  if (!(await verifyTurnstileToken(turnstileToken))) {
    return { ok: false, error: messages.errors.turnstileFailed };
  }

  const insertPayload = {
    ...fields,
    subtype: parsed.data.subtype === "" ? null : parsed.data.subtype,
    description_md: parsed.data.description_md === "" ? null : parsed.data.description_md,
    venue_name: parsed.data.venue_name === "" ? null : parsed.data.venue_name,
    address: parsed.data.address === "" ? null : parsed.data.address,
    city: parsed.data.city === "" ? null : parsed.data.city,
    online_url: parsed.data.online_url === "" ? null : parsed.data.online_url,
    registration_url: parsed.data.registration_url === "" ? null : parsed.data.registration_url,
    photo_album_url: parsed.data.photo_album_url === "" ? null : parsed.data.photo_album_url,
    cover_path: parsed.data.cover_path === "" ? null : parsed.data.cover_path,
    host_page_suggestion:
      parsed.data.host_page_suggestion === "" ? null : parsed.data.host_page_suggestion,
    host_page_id: parsed.data.host_page_id ?? null,
    host_institution_id: parsed.data.host_institution_id ?? null,
  };

  const { data, error } = await supabase
    .from("events")
    .insert(insertPayload)
    .select("id, slug, status, auto_approved, host_page_id, submitted_by")
    .single();

  if (error) {
    return { ok: false, error: mapEventError(error.message) };
  }

  // Best effort, same reasoning as revalidateSafely: the event itself is already correctly saved
  // (pending or auto-published), so a note or a section row failing to write must not tell the
  // submitter nothing happened. The submitter can add them later from the edit form (#30).
  const sectionsWarning = !(await writeSections(supabase, data.id, { submitter_note, people, schedule }));

  if (publishedOnInsert(data)) {
    const [pageHandle, profileHandle] = await Promise.all([
      resolvePageHandle(supabase, data.host_page_id),
      resolveProfileHandle(supabase, data.submitted_by),
    ]);
    revalidateSafely({ slug: data.slug, pageHandle, profileHandle });
  }

  return {
    ok: true,
    slug: data.slug,
    status: data.status,
    autoApproved: data.auto_approved,
    ...(sectionsWarning ? { sectionsWarning: true } : {}),
  };
}

/* ------------------------------------------------------------------ */
/*  Edit event (FR-VER-3: publish without re-review revalidation)     */
/* ------------------------------------------------------------------ */

export async function editEventAction(
  input: EditEventInput,
): Promise<ActionResult<{ slug: string; status: string; publishedWithoutReview: boolean }>> {
  const parsed = editEventSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const { eventId, people, schedule, ...updates } = parsed.data;

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data: currentEvent, error: readError } = await supabase
    .from("events")
    .select("slug, status, host_page_id, submitted_by")
    .eq("id", eventId)
    .maybeSingle();

  if (readError) {
    return { ok: false, error: mapEventError(readError.message) };
  }
  if (!currentEvent) {
    return { ok: false, error: messages.errors.notFound };
  }

  const updatePayload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(updates)) {
    if (value === undefined) continue;
    updatePayload[key] = typeof value === "string" && value === "" ? null : value;
  }

  const { data, error } = await supabase
    .from("events")
    .update(updatePayload)
    .eq("id", eventId)
    .select("slug, status, host_page_id, submitted_by")
    .single();

  if (error) {
    return { ok: false, error: mapEventError(error.message) };
  }

  // Write sections (delete existing, insert new) if provided
  if (people !== undefined || schedule !== undefined) {
    const ok = await writeEditSections(supabase, eventId, { people, schedule });
    if (!ok) {
      console.warn("sections write failed for event", eventId);
    }
  }

  // The DB keeps status 'approved' only when the edit needed no re-review; a slug is locked once
  // approved, so the event page URL does not change under us.
  if (needsPublicRevalidation(currentEvent, data)) {
    const hostPageIds = new Set(
      [currentEvent.host_page_id, data.host_page_id].filter((id): id is string => Boolean(id)),
    );
    const pageHandles = (
      await Promise.all([...hostPageIds].map((id) => resolvePageHandle(supabase, id)))
    ).filter((handle): handle is string => Boolean(handle));
    const profileHandle = await resolveProfileHandle(supabase, data.submitted_by);
    revalidateSafely({ slug: data.slug, pageHandles, profileHandle });
  }

  return {
    ok: true,
    slug: data.slug,
    status: data.status,
    publishedWithoutReview: publishedWithoutReview(currentEvent, data),
  };
}

/* ------------------------------------------------------------------ */
/*  Cancel event (FR-SUB-9)                                           */
/* ------------------------------------------------------------------ */

export async function cancelEventAction(input: CancelEventInput): Promise<ActionResult> {
  const parsed = cancelEventSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data: currentEvent, error: readError } = await supabase
    .from("events")
    .select("slug, host_page_id, submitted_by")
    .eq("id", parsed.data.eventId)
    .maybeSingle();
  if (readError) {
    return { ok: false, error: mapEventError(readError.message) };
  }
  if (!currentEvent) {
    return { ok: false, error: messages.errors.notFound };
  }

  const { error } = await supabase.rpc("cancel_event", { p_event_id: parsed.data.eventId });
  if (error) {
    return { ok: false, error: mapEventError(error.message) };
  }

  // Still public at the same URL (with a cancelled banner), so the cache must drop the old copy now.
  const [pageHandle, profileHandle] = await Promise.all([
    resolvePageHandle(supabase, currentEvent.host_page_id),
    resolveProfileHandle(supabase, currentEvent.submitted_by),
  ]);
  revalidateSafely({ slug: currentEvent.slug, pageHandle, profileHandle });

  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

/** The note and the People/Schedule rows for a freshly inserted event. Returns false on any failure. */
async function writeSections(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  eventId: string,
  sections: { submitter_note?: string; people?: PersonInput[]; schedule?: ScheduleItemInput[] },
): Promise<boolean> {
  let ok = true;
  if (sections.submitter_note) {
    const { error } = await supabase
      .from("event_review")
      .update({ submitter_note: sections.submitter_note })
      .eq("event_id", eventId);
    if (error) {
      console.error("submitter_note write failed", error.message);
      ok = false;
    }
  }
  if (sections.people?.length) {
    const rows = sections.people.map((p) => ({
      event_id: eventId,
      name: p.name,
      role: p.role,
      title: p.title || null,
      link_url: p.link_url || null,
      // consent is app-side only (FR-TYPE-13), not stored
    }));
    const { error } = await supabase.from("event_people").insert(rows);
    if (error) {
      console.error("event_people write failed", error.message);
      ok = false;
    }
  }
  if (sections.schedule?.length) {
    const rows = sections.schedule.map((s) => ({
      event_id: eventId,
      starts_at: s.starts_at,
      ends_at: s.ends_at || null,
      title: s.title,
      description: s.description || null,
      track: s.track || null,
      person_ids: s.person_ids || [],
    }));
    const { error } = await supabase.from("event_schedule").insert(rows);
    if (error) {
      console.error("event_schedule write failed", error.message);
      ok = false;
    }
  }
  return ok;
}

/** Delete and re-insert People/Schedule rows for an existing event. Returns false on any failure. */
async function writeEditSections(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  eventId: string,
  sections: { people?: PersonInput[] | null; schedule?: ScheduleItemInput[] | null },
): Promise<boolean> {
  let ok = true;
  if (sections.people !== undefined) {
    const { error: delErr } = await supabase.from("event_people").delete().eq("event_id", eventId);
    if (delErr) {
      console.error("event_people delete failed", delErr.message);
      ok = false;
    }
    if (sections.people?.length) {
      const rows = sections.people.map((p) => ({
        event_id: eventId,
        name: p.name,
        role: p.role,
        title: p.title || null,
        link_url: p.link_url || null,
      }));
      const { error } = await supabase.from("event_people").insert(rows);
      if (error) {
        console.error("event_people write failed", error.message);
        ok = false;
      }
    }
  }
  if (sections.schedule !== undefined) {
    const { error: delErr } = await supabase.from("event_schedule").delete().eq("event_id", eventId);
    if (delErr) {
      console.error("event_schedule delete failed", delErr.message);
      ok = false;
    }
    if (sections.schedule?.length) {
      const rows = sections.schedule.map((s) => ({
        event_id: eventId,
        starts_at: s.starts_at,
        ends_at: s.ends_at || null,
        title: s.title,
        description: s.description || null,
        track: s.track || null,
        person_ids: s.person_ids || [],
      }));
      const { error } = await supabase.from("event_schedule").insert(rows);
      if (error) {
        console.error("event_schedule write failed", error.message);
        ok = false;
      }
    }
  }
  return ok;
}

async function resolveProfileHandle(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  profileId: string | null,
): Promise<string | undefined> {
  if (!profileId) return undefined;
  const { data } = await supabase.from("profiles").select("handle").eq("id", profileId).maybeSingle();
  return data?.handle ?? undefined;
}

async function resolvePageHandle(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  hostPageId: string | null,
): Promise<string | undefined> {
  if (!hostPageId) return undefined;
  const { data: pageData } = await supabase
    .from("pages")
    .select("handle")
    .eq("id", hostPageId)
    .maybeSingle();
  return pageData?.handle ?? undefined;
}
