import type { Metadata } from "next";
import Link from "next/link";
import { messages } from "@/lib/messages/en";

const d = messages.deleteAccount;

export const metadata: Metadata = { title: d.doneTitle, robots: { index: false } };

// FR-LEGAL-3: where deleteAccountAction lands. Static: no session, no user data.
export default function AccountDeletedPage() {
  return (
    <div className="card flex max-w-2xl flex-col items-start gap-4" data-testid="account-deleted">
      <h1 className="text-2xl font-bold text-fg">{d.doneTitle}</h1>
      <p className="text-fg-muted">{d.doneBody}</p>
      <Link href="/" className="btn-primary">
        {d.doneHome}
      </Link>
    </div>
  );
}
