"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { createUserClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";
import { ACCOUNT_DELETED_PATH, confirmationMatches, deleteAccountErrorMessage } from "./delete-account";

export type DeleteAccountState = { error: string | null };

/**
 * FR-LEGAL-3. Server Actions are public endpoints (AGENTS.md rule 6): the only input is the typed
 * confirmation; who is deleted comes from the verified JWT, and delete_my_account() deletes
 * auth.uid() and nothing else. Runs on the user's own JWT, never a service-role key (rule 4).
 */
export async function deleteAccountAction(_prev: DeleteAccountState, form: FormData): Promise<DeleteAccountState> {
  const supabase = await createUserClient();
  const { data: claims, error: claimsErr } = await supabase.auth.getClaims();
  const uid = claims?.claims?.sub;
  if (claimsErr || !uid) return { error: messages.errors.authRequired };

  const { data: profile } = await supabase.from("profiles").select("handle").eq("id", uid).maybeSingle();
  const handle = typeof profile?.handle === "string" ? profile.handle : null;
  if (!handle) return { error: messages.errors.generic };
  if (!confirmationMatches(form.get("confirm"), handle)) return { error: messages.deleteAccount.confirmMismatch };

  const { error } = await supabase.rpc("delete_my_account");
  if (error) {
    if (!(error.code === "P0001" && error.message === "owns_page")) console.error("delete_my_account failed", error.code);
    return { error: deleteAccountErrorMessage(error) };
  }

  // The cached public profile would otherwise keep showing for up to an hour (ISR).
  revalidatePath(`/u/${handle}`);
  // The user and their refresh tokens are already gone; "local" just clears the session cookies
  // without a pointless call to the auth server.
  await supabase.auth.signOut({ scope: "local" });
  redirect(safeNextPath(ACCOUNT_DELETED_PATH));
}
