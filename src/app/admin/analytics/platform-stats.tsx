import { messages } from "@/lib/messages/en";
import type { PlatformStats } from "@/modules/analytics";
import { BarList } from "./bar-list";

const m = messages.admin.analytics.platform;
const nf = new Intl.NumberFormat("en-US");

/** Platform totals (FR-ADM-15). Rows keep a fixed order, so a number is always in the same place. */
export function PlatformStatsSection({ stats }: { stats: PlatformStats | null }) {
  return (
    <section className="flex flex-col gap-4" aria-labelledby="platform-heading">
      <h2 id="platform-heading" className="text-xl font-semibold text-fg">{m.heading}</h2>
      {stats ? <Totals s={stats} /> : <p role="alert" className="text-sm text-warning">{m.unavailable}</p>}
    </section>
  );
}

function Totals({ s }: { s: PlatformStats }) {
  const { accounts: a, pages: p, events: e, engagement: g } = s;
  const tiles: [label: string, value: number, detail: string][] = [
    [m.accounts, a.total, m.newAccounts(a.new_30d)],
    [m.activeAccounts, a.active_30d, m.activeAccountsDetail],
    [m.pages, p.total, m.pagesDetail(p.approved, p.pending, p.rejected)],
    [m.upcomingEvents, e.upcoming, m.upcomingEventsDetail(e.total)],
    [m.pageOwners, s.page_team.owners, m.pageOwnersDetail],
    [m.pageAdmins, s.page_team.admins, m.pageAdminsDetail],
    [m.approvedOrganisers, s.roles.approved_organisers, m.approvedOrganisersDetail],
    [m.techhubAdmins, s.roles.admins, m.techhubAdminsDetail],
  ];
  const rows = <K extends string>(labels: Record<K, string>, values: NoInfer<Record<K, number>>) =>
    (Object.keys(labels) as K[]).map((key) => ({ key, label: labels[key], value: values[key] }));

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([label, value, detail]) => (
          <div key={label} className="rounded-xl border border-line bg-surface p-4">
            <dt className="text-sm text-fg-muted">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums text-fg">{nf.format(value)}</dd>
            <dd className="text-xs text-fg-muted">{detail}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-2">
        <BarList title={m.accountsByRole} rows={rows(m.accountRoles, a)} note={m.accountsByRoleNote} />
        <BarList title={m.eventsByStatus} rows={rows(m.eventStatuses, e)} />
        <BarList title={m.pagesByType} rows={rows(m.pageTypes, p)} note={m.verifiedPages(p.verified)} />
        <BarList title={m.engagement} rows={rows(m.engagementKinds, g)} />
      </div>
    </>
  );
}
