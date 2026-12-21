"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";
import {
  fieldErrorsOf,
  linksObject,
  mapInstitutionRequestDbError,
  mapProfileDbError,
  onboardingFields,
  onboardingSchema,
  profileFormFields,
  profileFormSchema,
  type FieldErrors,
} from "./profile-schema";

export type ProfileFormState = { status: "idle" | "saved" | "error"; errors: FieldErrors };

type Client = Awaited<ReturnType<typeof createUserClient>>;

/**
 * Server Actions are public endpoints (AGENTS.md rule 6): authenticate, validate with zod, and never
 * take the user id from the client. Every write is `where id = <JWT sub>` and RLS checks it again.
 * The column grants on profiles/profile_private limit what any client can write at all.
 */
async function requireUser(): Promise<{ supabase: Client; uid: string } | null> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.auth.getClaims();
  const uid = data?.claims?.sub;
  if (error || !uid) return null;
  return { supabase, uid };
}

const fail = (errors: FieldErrors): ProfileFormState => ({ status: "error", errors });

/** profile_private normally exists from signup (handle_new_user); insert it if an old account lacks it. */
async function writePrivate(supabase: Client, uid: string, values: Record<string, unknown>) {
  const { data, error } = await supabase.from("profile_private").update(values).eq("user_id", uid).select("user_id");
  if (error || (data && data.length > 0)) return error;
  // user_id is not insertable: it defaults to auth.uid(), and RLS checks it.
  const ins = await supabase.from("profile_private").insert(values);
  return ins.error;
}

/**
 * FR-INST-3: "Other, request it" files a request; the trigger enforces 3 per user per day. Runs
 * before the profile writes so a refused request saves nothing, and is skipped when the same name
 * is already waiting, so retrying a failed save doesn't use up the daily limit.
 */
async function requestInstitution(supabase: Client, uid: string, name: string): Promise<FieldErrors | null> {
  const { data: open, error: readErr } = await supabase
    .from("institution_requests")
    .select("name")
    .eq("user_id", uid)
    .eq("status", "open");
  if (readErr) return { institutionRequest: messages.errors.generic };
  if (open?.some((r) => r.name.toLowerCase() === name.toLowerCase())) return null;
  const { error } = await supabase.from("institution_requests").insert({ name });
  if (!error) return null;
  const { field, message } = mapInstitutionRequestDbError(error);
  if (message === messages.errors.generic) console.error("institution request failed", error.code);
  return { [field]: message };
}

/** Refresh the cached public profile (ISR) for the old and new handle. Rare: profile saves only. */
function revalidateProfile(...handles: (string | null | undefined)[]) {
  for (const h of new Set(handles)) if (h) revalidatePath(`/u/${h}`);
}

/** FR-PRO-4, FR-AUTH-9, NFR-PRIV-5: the /me editor. */
export async function updateProfileAction(_prev: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const auth = await requireUser();
  if (!auth) return fail({ form: messages.errors.authRequired });
  const { supabase, uid } = auth;

  const parsed = profileFormSchema.safeParse(profileFormFields(form));
  if (!parsed.success) return fail(fieldErrorsOf(parsed.error));
  const v = parsed.data;

  if (v.institutionRequest) {
    const reqErr = await requestInstitution(supabase, uid, v.institutionRequest);
    if (reqErr) return fail(reqErr);
  }

  const { data: before } = await supabase.from("profiles").select("handle").eq("id", uid).maybeSingle();

  const { error: pErr } = await supabase
    .from("profiles")
    .update({
      display_name: v.displayName,
      handle: v.handle,
      role: v.role,
      bio: v.bio,
      organisation: v.organisation,
      links: linksObject(v),
    })
    .eq("id", uid);
  if (pErr) {
    const { field, message } = mapProfileDbError(pErr);
    if (!field) console.error("profile update failed", pErr.code);
    return fail({ [field ?? "form"]: message });
  }

  const ppErr = await writePrivate(supabase, uid, {
    city: v.city,
    interests: v.interests,
    institution_id: v.institutionId,
    show_institution: v.showInstitution,
    show_going: v.showGoing,
    show_interested: v.showInterested,
    notify_reminders: v.notifyReminders,
  });
  if (ppErr) {
    const { field, message } = mapProfileDbError(ppErr);
    if (!field) console.error("profile_private update failed", ppErr.code);
    return fail({ [field ?? "form"]: message });
  }

  revalidateProfile(before?.handle, v.handle);
  revalidatePath("/me");
  return { status: "saved", errors: {} };
}

/**
 * FR-PRO-3, NFR-PRIV-6: the one-time onboarding screen. Both buttons need the age confirmation.
 * Skip saves only that (plus the "onboarded" marker, so the screen is shown once); Continue also
 * saves handle, role, interests, city and institution (or files an institution request). Then on to the pending action (FR-AUTH-4) via `next`.
 */
export async function completeOnboardingAction(_prev: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const auth = await requireUser();
  if (!auth) return fail({ form: messages.errors.authRequired });
  const { supabase, uid } = auth;

  const next = safeNextPath(typeof form.get("next") === "string" ? (form.get("next") as string) : "/");
  const parsed = onboardingSchema.safeParse(onboardingFields(form));
  if (!parsed.success) return fail(fieldErrorsOf(parsed.error));
  const v = parsed.data;

  // The trigger replaces both timestamps with now(); the client can't backdate them.
  const now = new Date().toISOString();
  const marker = { onboarded_at: now, age_confirmed_at: now };

  if (v.intent === "continue") {
    if (v.institutionRequest) {
      const reqErr = await requestInstitution(supabase, uid, v.institutionRequest);
      if (reqErr) return fail(reqErr);
    }
    // Private fields first: if they fail, the user is not marked onboarded and can retry.
    const ppErr = await writePrivate(supabase, uid, {
      city: v.city,
      interests: v.interests,
      institution_id: v.institutionId,
    });
    if (ppErr) {
      const { field, message } = mapProfileDbError(ppErr);
      return fail({ [field ?? "form"]: message });
    }
    const { data: before } = await supabase.from("profiles").select("handle").eq("id", uid).maybeSingle();
    // The trigger starts the 30-day handle clock only if the handle actually changes.
    const { error } = await supabase
      .from("profiles")
      .update({ handle: v.handle, role: v.role, ...marker })
      .eq("id", uid);
    if (error) {
      const { field, message } = mapProfileDbError(error);
      if (!field) console.error("onboarding update failed", error.code);
      return fail({ [field ?? "form"]: message });
    }
    revalidateProfile(before?.handle, v.handle);
  } else {
    const { error } = await supabase.from("profiles").update(marker).eq("id", uid);
    if (error) {
      console.error("onboarding skip failed", error.code);
      return fail({ form: messages.errors.generic });
    }
  }

  redirect(next.startsWith("/me/onboarding") ? "/" : next);
}
