import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { DeleteAccountForm, getCurrentUser, getMyHandle } from "@/modules/identity";
import { listMyPages } from "@/modules/pages";

const d = messages.deleteAccount;

export const metadata: Metadata = { title: d.title, robots: { index: false } };

// FR-LEGAL-3. Reads the session, so it is dynamic and never cached (SEC-14). Listing owned pages
// here is UX only: delete_my_account() refuses with 'owns_page' whatever this page shows.
export default async function DeleteAccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me/delete");
  const [handle, pages] = await Promise.all([getMyHandle(user.id), listMyPages()]);
  if (!handle) redirect("/login?next=/me/delete");

  return (
    <div className="page-column flex flex-col gap-6">
      <h1 className="text-3xl font-bold text-fg">{d.title}</h1>
      <div className="flex flex-col gap-2 text-fg-soft">
        <p>{d.intro}</p>
        <ul className="list-disc space-y-1 pl-6">
          <li>{d.removes}</li>
          <li>{d.anonymises}</li>
          <li>{d.signsOut}</li>
        </ul>
      </div>
      {pages.length > 0 && (
        <section role="alert" className="card flex flex-col gap-3 border-warning/50" data-testid="owns-pages">
          <h2 className="text-lg font-bold text-warning">{d.ownsPagesTitle}</h2>
          <p className="text-sm text-fg-muted">{d.ownsPagesBody}</p>
          <ul className="list-disc pl-6 text-sm">
            {pages.map((p) => (
              <li key={p.id}>
                {p.name} <span className="text-fg-muted">@{p.handle}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <DeleteAccountForm handle={handle} blocked={pages.length > 0} />
    </div>
  );
}
