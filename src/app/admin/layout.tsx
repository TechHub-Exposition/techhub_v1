import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { getCurrentUser, isCurrentUserAdmin } from "@/modules/identity";

const m = messages.admin;

// FR-ADM-1: route-level gate. UX only - every write below is still authorized in Postgres.
// Reads the session, so this subtree is never cached (SEC-14).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");
  if (!(await isCurrentUserAdmin())) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold text-fg">{m.navTitle}</h1>
        <nav className="flex flex-wrap gap-2">
          <Link href="/admin" className="btn-secondary">
            {m.eventsTab}
          </Link>
          <Link href="/admin/events/new" className="btn-secondary">
            {m.newEventTab}
          </Link>
          <Link href="/admin/pages" className="btn-secondary">
            {m.pagesTab}
          </Link>
          <Link href="/admin/organisers" className="btn-secondary">
            {m.organisersTab}
          </Link>
          <Link href="/admin/stories" className="btn-secondary">
            {m.storiesTab}
          </Link>
          <Link href="/admin/reports" className="btn-secondary">
            {m.reportsTab}
          </Link>
          <Link href="/admin/unreviewed" className="btn-secondary">
            {m.unreviewedTab}
          </Link>
          <Link href="/admin/audit" className="btn-secondary">
            {m.auditTab}
          </Link>
          <Link href="/admin/taxonomy" className="btn-secondary">
            {m.taxonomyTab}
          </Link>
          <Link href="/admin/institutions" className="btn-secondary">
            {m.institutionsTab}
          </Link>
        </nav>
      </div>
      {children}
    </div>
  );
}
