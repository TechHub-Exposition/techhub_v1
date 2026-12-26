"use server";

import type { z } from "zod";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { cleanDetails, validateEventDetails } from "./details-schema";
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
  type FaqInput,
  type KeyDateInput,
  type OrgInput,
  type PersonInput,
  type PrizeInput,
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
  if (msg.includes("host_page_required")) return messages.organiser.errors.hostPageRequired;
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
  ActionResult<{ slug: string; status: string; autoApproved: boolean; failedSections?: string[] }>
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
  const { turnstileToken, submitter_note, people, schedule, orgs, prizes, faqs, key_dates, details, ...fields } = parsed.data;
  if (!(await verifyTurnstileToken(turnstileToken))) {
    return { ok: false, error: messages.errors.turnstileFailed };
  }

  const insertPayload = {
    ...fields,
    details: cleanDetails(details),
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
  const failedSections = await writeSections(supabase, data.id, {
    submitter_note,
    people,
    schedule,
    orgs,
    prizes,
    faqs,
    key_dates,
  });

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
    ...(failedSections.length ? { failedSections } : {}),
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

  const { eventId, people, schedule, orgs, prizes, faqs, key_dates, ...updates } = parsed.data;

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) {
    return { ok: false, error: messages.errors.authRequired };
  }

  const { data: currentEvent, error: readError } = await supabase
    .from("events")
    .select("slug, status, host_page_id, submitted_by, type, subtype")
    .eq("id", eventId)
    .maybeSingle();

  if (readError) {
    return { ok: false, error: mapEventError(readError.message) };
  }
  if (!currentEvent) {
    return { ok: false, error: messages.errors.notFound };
  }

  if (updates.details !== undefined) {
    const effectiveType = updates.type ?? currentEvent.type;
    const effectiveSubtype =
      updates.subtype === undefined
        ? currentEvent.subtype
        : updates.subtype === ""
          ? null
          : updates.subtype;
    const check = validateEventDetails(effectiveType, effectiveSubtype, updates.details);
    if (!check.ok) {
      return { ok: false, error: messages.errors.invalidInput, field: "details" };
    }
    updates.details = check.data;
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

  let failedSection: string | null = null;
  // Diff-update sections if provided; never delete+re-insert unchanged rows (FR-SUB-8).
  if (
    people !== undefined ||
    schedule !== undefined ||
    orgs !== undefined ||
    prizes !== undefined ||
    faqs !== undefined ||
    key_dates !== undefined
  ) {
    failedSection = await writeEditSections(supabase, eventId, { people, schedule, orgs, prizes, faqs, key_dates });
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

  if (failedSection) return { ok: false, error: messages.eventEdit.partialSave(failedSection) };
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

function resolvePersonIds(
  personIds: string[] | undefined,
  personIdMap: Map<string, string>,
): string[] {
  if (!personIds?.length) return [];
  const seen = new Set<string>();
  const resolved: string[] = [];
  for (const key of personIds) {
    const mapped = personIdMap.get(key);
    if (mapped && !seen.has(mapped)) {
      seen.add(mapped);
      resolved.push(mapped);
    }
  }
  return resolved;
}

function toOrgRow(o: OrgInput) {
  return {
    name: o.name,
    kind: o.kind,
    tier_label: o.tier_label || null,
    logo_path: o.logo_path || null,
    link_url: o.link_url || null,
    booth: o.booth || null,
    slot_starts_at: o.slot_starts_at || null,
  };
}

function toPrizeRow(p: PrizeInput) {
  return {
    place_label: p.place_label,
    amount_lkr: p.amount_lkr ?? null,
    description: p.description || null,
  };
}

function toFaqRow(q: FaqInput) {
  return {
    kind: q.kind,
    question: q.question,
    answer: q.answer || null,
  };
}

function toKeyDateRow(d: KeyDateInput) {
  return { kind: d.kind, title: d.title, at: d.at, has_time: d.has_time };
}

/** The note and section rows for a freshly inserted event. Return the labels of failed writes. */
async function writeSections(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  eventId: string,
  sections: {
    submitter_note?: string;
    people?: PersonInput[];
    schedule?: ScheduleItemInput[];
    orgs?: OrgInput[];
    prizes?: PrizeInput[];
    faqs?: FaqInput[];
    key_dates?: KeyDateInput[];
  },
): Promise<string[]> {
  const failed: string[] = [];
  if (sections.submitter_note) {
    const { error } = await supabase
      .from("event_review")
      .update({ submitter_note: sections.submitter_note })
      .eq("event_id", eventId);
    if (error) {
      console.error("submitter_note write failed", error.message);
      failed.push(messages.submit.noteLabel);
    }
  }
  const personIdMap = new Map<string, string>();
  if (sections.people?.length) {
    const rows = sections.people.map((p) => ({
      event_id: eventId,
      name: p.name,
      role: p.role,
      title: p.title || null,
      link_url: p.link_url || null,
      ...(p.photo_path ? { photo_path: p.photo_path } : {}),
      // consent is app-side only (FR-TYPE-13), not stored
    }));
    const { data: insertedPeople, error } = await supabase
      .from("event_people")
      .insert(rows)
      .select("id");
    if (error) {
      console.error("event_people write failed", error.message);
      failed.push(messages.submit.peopleSectionTitle);
    } else if (Array.isArray(insertedPeople)) {
      sections.people.forEach((p, idx) => {
        const dbId = (insertedPeople[idx] as { id?: string } | undefined)?.id;
        if (p.id && dbId) personIdMap.set(p.id, dbId);
      });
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
      person_ids: resolvePersonIds(s.person_ids, personIdMap),
    }));
    const { error } = await supabase.from("event_schedule").insert(rows);
    if (error) {
      console.error("event_schedule write failed", error.message);
      failed.push(messages.submit.scheduleSectionTitle);
    }
  }
  if (sections.orgs?.length) {
    const rows = sections.orgs.map((o, idx) => ({ event_id: eventId, sort: idx, ...toOrgRow(o) }));
    const { error } = await supabase.from("event_orgs").insert(rows);
    if (error) {
      console.error("event_orgs write failed", error.message);
      failed.push(messages.submit.orgsSectionTitle);
    }
  }
  if (sections.prizes?.length) {
    const rows = sections.prizes.map((p, idx) => ({ event_id: eventId, sort: idx, ...toPrizeRow(p) }));
    const { error } = await supabase.from("event_prizes").insert(rows);
    if (error) {
      console.error("event_prizes write failed", error.message);
      failed.push(messages.submit.prizesSectionTitle);
    }
  }
  if (sections.faqs?.length) {
    const rows = sections.faqs.map((q, idx) => ({ event_id: eventId, sort: idx, ...toFaqRow(q) }));
    const { error } = await supabase.from("event_faq").insert(rows);
    if (error) {
      console.error("event_faq write failed", error.message);
      failed.push(messages.submit.faqsSectionTitle);
    }
  }
  if (sections.key_dates?.length) {
    const rows = sections.key_dates.map((d) => ({ event_id: eventId, ...toKeyDateRow(d) }));
    const { error } = await supabase.from("event_key_dates").insert(rows);
    if (error) {
      console.error("event_key_dates write failed", error.message);
      failed.push(messages.keyDates.heading);
    }
  }
  return failed;
}

type ExistingPersonRow = {
  id: string;
  name: string;
  role: string;
  title: string | null;
  photo_path: string | null;
  link_url: string | null;
};

type ExistingScheduleRow = {
  id: string;
  starts_at: string;
  ends_at: string | null;
  title: string;
  description: string | null;
  track: string | null;
  person_ids: string[] | null;
};

function sameInstant(a: string | null, b: string | null): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return new Date(a).getTime() === new Date(b).getTime();
}

function sameStringArray(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

async function diffSimpleSection<
  T extends { id?: string },
  E extends { id: string },
>(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  table: "event_orgs" | "event_prizes" | "event_faq",
  eventId: string,
  selectCols: string,
  incoming: T[],
  normalize: (item: T, sort: number) => Record<string, unknown>,
  isChanged: (existing: E, normalized: Record<string, unknown>) => boolean,
): Promise<boolean> {
  const { data: existingData, error: readErr } = await supabase
    .from(table)
    .select(selectCols)
    .eq("event_id", eventId);
  if (readErr) {
    console.error(`${table} read failed`, readErr.message);
    return false;
  }
  const existing = (existingData ?? []) as unknown as E[];
  const existingById = new Map(existing.map((r) => [r.id, r]));
  const keptIds = new Set<string>();
  const toInsert: Record<string, unknown>[] = [];

  for (let i = 0; i < incoming.length; i++) {
    const item = incoming[i];
    const normalized = normalize(item, i);
    const prev = item.id ? existingById.get(item.id) : undefined;
    if (prev) {
      keptIds.add(prev.id);
      if (isChanged(prev, normalized)) {
        const { error: updErr } = await supabase.from(table).update(normalized).eq("id", prev.id);
        if (updErr) {
          console.error(`${table} update failed`, updErr.message);
          return false;
        }
      }
    } else {
      toInsert.push({ event_id: eventId, ...normalized });
    }
  }

  if (toInsert.length > 0) {
    const { error: insErr } = await supabase.from(table).insert(toInsert);
    if (insErr) {
      console.error(`${table} insert failed`, insErr.message);
      return false;
    }
  }

  const removedIds = existing.filter((r) => !keptIds.has(r.id)).map((r) => r.id);
  if (removedIds.length > 0) {
    const { error: delErr } = await supabase.from(table).delete().in("id", removedIds);
    if (delErr) {
      console.error(`${table} delete failed`, delErr.message);
      return false;
    }
  }
  return true;
}

/**
 * Key dates (FR-TYPE-18) on an edit. Removed rows go first: the table allows one row of each single
 * kind, so a replacement "Registration closes" would clash with the one it replaces.
 */
async function writeKeyDates(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  eventId: string,
  incoming: KeyDateInput[],
): Promise<boolean> {
  const failed = (step: string, message: string) => (console.error(`event_key_dates ${step} failed`, message), false);
  const { data, error } = await supabase
    .from("event_key_dates")
    .select("id, kind, title, at, has_time")
    .eq("event_id", eventId);
  if (error) return failed("read", error.message);
  const existing = new Map(((data ?? []) as (KeyDateInput & { id: string })[]).map((row) => [row.id, row]));
  const kept = new Set(incoming.map((d) => d.id));
  const removed = [...existing.keys()].filter((id) => !kept.has(id));
  if (removed.length) {
    const { error: deleteError } = await supabase.from("event_key_dates").delete().in("id", removed);
    if (deleteError) return failed("delete", deleteError.message);
  }
  for (const d of incoming) {
    const old = d.id ? existing.get(d.id) : undefined;
    // The database keeps the main event's date itself, so only its name can change here.
    const same = old && old.kind === d.kind && old.title === d.title &&
      (d.kind === "main_event" || (old.has_time === d.has_time && sameInstant(old.at, d.at)));
    if (!old || same) continue;
    const { error: updateError } = await supabase.from("event_key_dates").update(toKeyDateRow(d)).eq("id", old.id);
    if (updateError) return failed("update", updateError.message);
  }
  const added = incoming.filter((d) => !d.id || !existing.has(d.id));
  if (added.length) {
    const { error: insertError } = await supabase
      .from("event_key_dates")
      .insert(added.map((d) => ({ event_id: eventId, ...toKeyDateRow(d) })));
    if (insertError) return failed("insert", insertError.message);
  }
  return true;
}

/**
 * Diff-update section rows for an existing event so unchanged rows keep their IDs and
 * don't fire re-review triggers (FR-SUB-8). Return the section where the save stopped.
 */
async function writeEditSections(
  supabase: Awaited<ReturnType<typeof createUserClient>>,
  eventId: string,
  sections: {
    people?: PersonInput[] | null;
    schedule?: ScheduleItemInput[] | null;
    orgs?: OrgInput[] | null;
    prizes?: PrizeInput[] | null;
    faqs?: FaqInput[] | null;
    key_dates?: KeyDateInput[] | null;
  },
): Promise<string | null> {
  const { data: existingPeopleData, error: peopleReadErr } = await supabase
    .from("event_people")
    .select("id, name, role, title, photo_path, link_url")
    .eq("event_id", eventId);
  if (peopleReadErr) {
    console.error("event_people read failed", peopleReadErr.message);
    return messages.eventEdit.peopleSectionTitle;
  }
  const existingPeople = (existingPeopleData ?? []) as ExistingPersonRow[];
  const existingPeopleById = new Map(existingPeople.map((r) => [r.id, r]));
  const personIdMap = new Map<string, string>();
  const removedPeopleIds: string[] = [];

  if (sections.people !== undefined && sections.people !== null) {
    const keptIds = new Set<string>();
    const toInsert: { clientKey?: string; row: Record<string, unknown> }[] = [];

    for (const p of sections.people) {
      const normalized = {
        name: p.name,
        role: p.role,
        title: p.title || null,
        photo_path: p.photo_path || null,
        link_url: p.link_url || null,
      };
      const existing = p.id ? existingPeopleById.get(p.id) : undefined;
      if (existing) {
        keptIds.add(existing.id);
        personIdMap.set(existing.id, existing.id);
        const changed =
          existing.name !== normalized.name ||
          existing.role !== normalized.role ||
          (existing.title ?? null) !== normalized.title ||
          (existing.photo_path ?? null) !== normalized.photo_path ||
          (existing.link_url ?? null) !== normalized.link_url;
        if (changed) {
          const { error: updErr } = await supabase
            .from("event_people")
            .update(normalized)
            .eq("id", existing.id);
          if (updErr) {
            console.error("event_people update failed", updErr.message);
            return messages.eventEdit.peopleSectionTitle;
          }
        }
      } else {
        toInsert.push({ clientKey: p.id, row: { event_id: eventId, ...normalized } });
      }
    }

    if (toInsert.length > 0) {
      const { data: inserted, error: insErr } = await supabase
        .from("event_people")
        .insert(toInsert.map((x) => x.row))
        .select("id");
      if (insErr) {
        console.error("event_people insert failed", insErr.message);
        return messages.eventEdit.peopleSectionTitle;
      }
      if (Array.isArray(inserted)) {
        toInsert.forEach((item, idx) => {
          const dbId = (inserted[idx] as { id?: string } | undefined)?.id;
          if (item.clientKey && dbId) personIdMap.set(item.clientKey, dbId);
        });
      }
    }

    for (const r of existingPeople) {
      if (!keptIds.has(r.id)) removedPeopleIds.push(r.id);
    }
  } else {
    for (const r of existingPeople) personIdMap.set(r.id, r.id);
  }

  if (sections.schedule !== undefined && sections.schedule !== null) {
    const { data: existingSchedData, error: schedReadErr } = await supabase
      .from("event_schedule")
      .select("id, starts_at, ends_at, title, description, track, person_ids")
      .eq("event_id", eventId);
    if (schedReadErr) {
      console.error("event_schedule read failed", schedReadErr.message);
      return messages.eventEdit.scheduleSectionTitle;
    }
    const existingSched = (existingSchedData ?? []) as ExistingScheduleRow[];
    const existingSchedById = new Map(existingSched.map((r) => [r.id, r]));
    const keptSchedIds = new Set<string>();
    const toInsertSched: Record<string, unknown>[] = [];

    for (const s of sections.schedule) {
      const normalized = {
        starts_at: s.starts_at,
        ends_at: s.ends_at || null,
        title: s.title,
        description: s.description || null,
        track: s.track || null,
        person_ids: resolvePersonIds(s.person_ids, personIdMap),
      };
      const existing = s.id ? existingSchedById.get(s.id) : undefined;
      if (existing) {
        keptSchedIds.add(existing.id);
        const changed =
          !sameInstant(existing.starts_at, normalized.starts_at) ||
          !sameInstant(existing.ends_at, normalized.ends_at) ||
          existing.title !== normalized.title ||
          (existing.description ?? null) !== normalized.description ||
          (existing.track ?? null) !== normalized.track ||
          !sameStringArray(existing.person_ids ?? [], normalized.person_ids);
        if (changed) {
          const { error: updErr } = await supabase
            .from("event_schedule")
            .update(normalized)
            .eq("id", existing.id);
          if (updErr) {
            console.error("event_schedule update failed", updErr.message);
            return messages.eventEdit.scheduleSectionTitle;
          }
        }
      } else {
        toInsertSched.push({ event_id: eventId, ...normalized });
      }
    }

    if (toInsertSched.length > 0) {
      const { error: insErr } = await supabase.from("event_schedule").insert(toInsertSched);
      if (insErr) {
        console.error("event_schedule insert failed", insErr.message);
        return messages.eventEdit.scheduleSectionTitle;
      }
    }

    const removedSchedIds = existingSched.filter((r) => !keptSchedIds.has(r.id)).map((r) => r.id);
    if (removedSchedIds.length > 0) {
      const { error: delErr } = await supabase
        .from("event_schedule")
        .delete()
        .in("id", removedSchedIds);
      if (delErr) {
        console.error("event_schedule delete failed", delErr.message);
        return messages.eventEdit.scheduleSectionTitle;
      }
    }
  }

  if (removedPeopleIds.length > 0) {
    const { error: delErr } = await supabase
      .from("event_people")
      .delete()
      .in("id", removedPeopleIds);
    if (delErr) {
      console.error("event_people delete failed", delErr.message);
      return messages.eventEdit.peopleSectionTitle;
    }
  }

  if (sections.orgs !== undefined && sections.orgs !== null) {
    const ok = await diffSimpleSection<
      OrgInput,
      {
        id: string;
        name: string;
        kind: string;
        tier_label: string | null;
        logo_path: string | null;
        link_url: string | null;
        booth: string | null;
        slot_starts_at: string | null;
        sort: number;
      }
    >(
      supabase,
      "event_orgs",
      eventId,
      "id, name, kind, tier_label, logo_path, link_url, booth, slot_starts_at, sort",
      sections.orgs,
      (o, sort) => ({ sort, ...toOrgRow(o) }),
      (e, n) =>
        e.name !== n.name ||
        e.kind !== n.kind ||
        (e.tier_label ?? null) !== n.tier_label ||
        (e.logo_path ?? null) !== n.logo_path ||
        (e.link_url ?? null) !== n.link_url ||
        (e.booth ?? null) !== n.booth ||
        !sameInstant(e.slot_starts_at, (n.slot_starts_at as string | null) ?? null) ||
        e.sort !== n.sort,
    );
    if (!ok) return messages.eventEdit.orgsSectionTitle;
  }

  if (sections.prizes !== undefined && sections.prizes !== null) {
    const ok = await diffSimpleSection<
      PrizeInput,
      { id: string; place_label: string; amount_lkr: number | null; description: string | null; sort: number }
    >(
      supabase,
      "event_prizes",
      eventId,
      "id, place_label, amount_lkr, description, sort",
      sections.prizes,
      (p, sort) => ({ sort, ...toPrizeRow(p) }),
      (e, n) =>
        e.place_label !== n.place_label ||
        (e.amount_lkr ?? null) !== n.amount_lkr ||
        (e.description ?? null) !== n.description ||
        e.sort !== n.sort,
    );
    if (!ok) return messages.eventEdit.prizesSectionTitle;
  }

  if (sections.faqs !== undefined && sections.faqs !== null) {
    const ok = await diffSimpleSection<
      FaqInput,
      { id: string; kind: string; question: string; answer: string | null; sort: number }
    >(
      supabase,
      "event_faq",
      eventId,
      "id, kind, question, answer, sort",
      sections.faqs,
      (q, sort) => ({ sort, ...toFaqRow(q) }),
      (e, n) =>
        e.kind !== n.kind ||
        e.question !== n.question ||
        (e.answer ?? null) !== n.answer ||
        e.sort !== n.sort,
    );
    if (!ok) return messages.eventEdit.faqsSectionTitle;
  }

  if (sections.key_dates && !(await writeKeyDates(supabase, eventId, sections.key_dates))) {
    return messages.keyDates.heading;
  }

  return null;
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
