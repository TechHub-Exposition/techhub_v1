import { notFound, redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { getCurrentUser, isCurrentUserAdmin } from "@/modules/identity";
import { Subnav } from "../subnav";

const m = messages.admin;

// FR-ADM-1: route-level gate. UX only - every write below is still authorized in Postgres.
// Reads the session, so this subtree is never cached (SEC-14).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");
  if (!(await isCurrentUserAdmin())) notFound();

  return (
    <div className="flex flex-col gap-6">
      <div className="section-head">
        <h1 className="text-3xl font-bold text-fg">{m.navTitle}</h1>
        <Subnav
          label={m.navTitle}
          items={[
            { href: "/admin", label: m.eventsTab, exact: true },
            { href: "/admin/events/new", label: m.newEventTab },
            { href: "/admin/pages", label: m.pagesTab },
            { href: "/admin/organisers", label: m.organisersTab },
            { href: "/admin/stories", label: m.storiesTab },
            { href: "/admin/reports", label: m.reportsTab },
            { href: "/admin/unreviewed", label: m.unreviewedTab },
            { href: "/admin/audit", label: m.auditTab },
            { href: "/admin/taxonomy", label: m.taxonomyTab },
            { href: "/admin/institutions", label: m.institutionsTab },
            { href: "/admin/analytics", label: m.analyticsTab },
          ]}
        />
      </div>
      {children}
    </div>
  );
}
