"use server";

import { z } from "zod";
import { postgresId } from "@/lib/postgres-id";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";

const pageFollowSchema = z.object({ pageId: postgresId });

type FollowActionResult =
  | { ok: true; following: boolean }
  | { ok: false; error: string };

export async function getMyFollowAction(input: { pageId: string }): Promise<FollowActionResult> {
  const parsed = pageFollowSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) return { ok: true, following: false };

  const { data, error } = await supabase
    .from("page_follows")
    .select("page_id")
    .eq("page_id", parsed.data.pageId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("getMyFollowAction failed", error.message);
    return { ok: false, error: messages.errors.generic };
  }
  return { ok: true, following: Boolean(data) };
}

export async function followPageAction(input: { pageId: string }): Promise<FollowActionResult> {
  const parsed = pageFollowSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) return { ok: false, error: messages.errors.authRequired };

  const { error } = await supabase
    .from("page_follows")
    .insert({ page_id: parsed.data.pageId });

  if (error && error.code !== "23505") {
    console.error("followPageAction failed", error.message);
    return { ok: false, error: messages.errors.generic };
  }
  return { ok: true, following: true };
}

export async function unfollowPageAction(input: { pageId: string }): Promise<FollowActionResult> {
  const parsed = pageFollowSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: messages.errors.invalidInput };

  const supabase = await createUserClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (authError || !userId) return { ok: false, error: messages.errors.authRequired };

  const { error } = await supabase
    .from("page_follows")
    .delete()
    .eq("page_id", parsed.data.pageId)
    .eq("user_id", userId);

  if (error) {
    console.error("unfollowPageAction failed", error.message);
    return { ok: false, error: messages.errors.generic };
  }
  return { ok: true, following: false };
}
