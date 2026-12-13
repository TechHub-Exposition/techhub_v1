"use server";

import { revalidatePath } from "next/cache";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import {
  deleteSeriesEditionSchema,
  saveSeriesEditionSchema,
  type SaveSeriesEditionInput,
  type SeriesActionResult,
} from "./series-schemas";

function mapSeriesError(raw: string | undefined): string {
  const msg = raw ?? "";
  if (msg) console.error("series edition action failed", msg);
  if (msg.includes("series_editions_page_id_year_key") || msg.includes("duplicate key")) return messages.series.duplicateYear;
  if (msg.includes("too_many_editions")) return messages.series.tooMany;
  if (msg.includes("not_event_series")) return messages.series.notSeries;
  if (msg.includes("row-level security") || msg.includes("permission denied")) return messages.errors.forbidden;
  if (msg.includes("event_not_on_page") || msg.includes("invalid_stat") || msg.includes("check constraint")) {
    return messages.errors.invalidInput;
  }
  return messages.errors.generic;
}

/** FR-SER-1: the series page shows approved entries, so refresh its ISR copy after a change. */
async function revalidateSeriesPage(pageId: string) {
  const supabase = await createUserClient();
  const { data } = await supabase.from("pages").select("handle").eq("id", pageId).maybeSingle();
  if (data?.handle) revalidatePath(`/p/${data.handle}`);
  revalidatePath("/me/pages/[handle]/editions", "page");
}

/** FR-SER-3: add or edit a past-edition entry. RLS limits writes to page members and admins. */
export async function saveSeriesEditionAction(input: SaveSeriesEditionInput): Promise<SeriesActionResult> {
  const parsed = saveSeriesEditionSchema.safeParse(input);
  if (!parsed.success) {
    const path = parsed.error.issues[0]?.path[0];
    return { ok: false, error: messages.errors.invalidInput, ...(typeof path === "string" ? { field: path } : {}) };
  }

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: false, error: messages.errors.authRequired };

  const v = parsed.data;
  const fields = {
    year: v.year,
    title: v.title,
    held_on: v.heldOn || null,
    cover_path: v.coverPath || null,
    story: v.story || null,
    stats: v.stats,
    highlight: v.highlight || null,
    photo_album_url: v.photoAlbumUrl || null,
    recap_url: v.recapUrl || null,
    event_id: v.eventId || null,
  };

  const query = v.id
    ? supabase.from("series_editions").update(fields).eq("id", v.id).eq("page_id", v.pageId)
    : supabase.from("series_editions").insert({ ...fields, page_id: v.pageId });
  const { data, error } = await query.select("status").maybeSingle();
  if (error) return { ok: false, error: mapSeriesError(error.message) };
  if (!data) return { ok: false, error: messages.errors.forbidden };

  await revalidateSeriesPage(v.pageId);
  return { ok: true, status: data.status as "pending" | "approved" | "rejected" };
}

/** FR-SER-3: remove an entry (page members and admins, via RLS). */
export async function deleteSeriesEditionAction(input: { id: string }): Promise<SeriesActionResult> {
  const parsed = deleteSeriesEditionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: false, error: messages.errors.authRequired };

  const { data, error } = await supabase
    .from("series_editions")
    .delete()
    .eq("id", parsed.data.id)
    .select("page_id")
    .maybeSingle();
  if (error) return { ok: false, error: mapSeriesError(error.message) };
  if (!data) return { ok: false, error: messages.errors.forbidden };

  await revalidateSeriesPage(data.page_id as string);
  return { ok: true, status: null };
}
