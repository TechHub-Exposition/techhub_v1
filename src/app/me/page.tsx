import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { getCurrentUser, signOut } from "@/modules/identity";

export const metadata: Metadata = { title: "Me", robots: { index: false } };

// Reads the session, so it is dynamic and never cached (SEC-14).
export default async function MePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me");

  return (
    <div className="card flex flex-col gap-4">
      <p className="eyebrow">{messages.auth.signedInAs}</p>
      <h1 className="text-2xl font-bold text-fg" data-testid="me-name">
        {user.name ?? user.email ?? user.id}
      </h1>
      <p className="meta-mono">{user.id}</p>
      <form action={signOut}>
        <button type="submit" className="btn-primary">
          {messages.auth.signOut}
        </button>
      </form>
    </div>
  );
}
