import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { getCurrentUser, getMyHandle, signOut } from "@/modules/identity";

export const metadata: Metadata = { title: messages.me.title, robots: { index: false } };

// Reads the session, so it is dynamic and never cached (SEC-14). The profile editor (FR-PRO-4)
// replaces the body of this page in T1.5 (#43).
export default async function MePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me");
  const handle = await getMyHandle(user.id);

  return (
    <div className="card flex flex-col gap-4">
      <p className="eyebrow">{messages.auth.signedInAs}</p>
      <h1 className="text-2xl font-bold text-fg" data-testid="me-name">
        {user.name ?? (handle ? `@${handle}` : user.id)}
      </h1>
      <nav className="flex flex-wrap gap-2">
        <Link href="/me/submissions" className="btn-secondary">
          {messages.me.mySubmissions}
        </Link>
        {handle && (
          <Link href={`/u/${handle}`} className="btn-secondary">
            {messages.me.viewProfile}
          </Link>
        )}
      </nav>
      <form action={signOut}>
        <button type="submit" className="btn-primary">
          {messages.auth.signOut}
        </button>
      </form>
    </div>
  );
}
