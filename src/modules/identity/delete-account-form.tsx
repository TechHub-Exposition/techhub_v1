"use client";
import Link from "next/link";
import { useActionState } from "react";
import { messages } from "@/lib/messages/en";
import { deleteAccountAction, type DeleteAccountState } from "./delete-account-actions";
import { describedBy, Field } from "./profile-fields";

const d = messages.deleteAccount;
const initial: DeleteAccountState = { error: null };

/**
 * FR-LEGAL-3: the explicit confirmation step. The user types their handle; the button stays
 * disabled while the page says they still own a page, because the database would refuse anyway.
 */
export function DeleteAccountForm({ handle, blocked }: { handle: string; blocked: boolean }) {
  const [state, action, pending] = useActionState(deleteAccountAction, initial);

  return (
    <form action={action} className="card flex flex-col gap-5" noValidate>
      <Field id="confirm" label={d.confirmLabel(handle)} error={state.error ?? undefined}>
        <input
          id="confirm"
          name="confirm"
          className="input"
          required
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          disabled={blocked}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={describedBy("confirm", false, state.error ?? undefined)}
        />
      </Field>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="btn-danger" disabled={blocked || pending}>
          {pending ? d.deleting : d.submit}
        </button>
        <Link href="/me" className="btn-secondary">
          {d.cancel}
        </Link>
      </div>
    </form>
  );
}
