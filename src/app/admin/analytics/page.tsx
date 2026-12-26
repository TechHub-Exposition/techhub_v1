import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import {
  ANALYTICS_RANGES,
  getPlatformStats,
  getSiteAnalytics,
  type AnalyticsRange,
  type Ranked,
  type SiteAnalytics,
} from "@/modules/analytics";
import { isCurrentUserAdmin } from "@/modules/identity";
import { BarList } from "./bar-list";
import { DailyChart } from "./daily-chart";
import { PlatformStatsSection } from "./platform-stats";

export const metadata: Metadata = { title: `${messages.admin.navTitle} · ${messages.admin.analyticsTab}`, robots: { index: false } };

const m = messages.admin.analytics;
const nf = new Intl.NumberFormat("en-US");
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

function countryLabel(code: string): string {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function RankedList({ title, rows, format = (s) => s }: { title: string; rows: Ranked[]; format?: (label: string) => string }) {
  return (
    <BarList
      title={title}
      rows={rows.map((r) => ({ key: r.label, label: format(r.label), value: r.visits }))}
      empty={m.empty}
    />
  );
}

// FR-ADM-14, FR-ADM-15. Checks admin itself: the layout's check runs in parallel with this page, and
// the traffic data comes from a server credential, not from Postgres under RLS.
export default async function AdminAnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  if (!(await isCurrentUserAdmin())) notFound();

  const { range: raw } = await searchParams;
  const range: AnalyticsRange = raw === "30d" ? "30d" : "7d";
  const [stats, result] = await Promise.all([getPlatformStats(), getSiteAnalytics(range)]);

  const tabs = (
    <nav className="flex gap-2" aria-label={m.rangeLabel}>
      {(Object.keys(ANALYTICS_RANGES) as AnalyticsRange[]).map((r) => (
        <Link
          key={r}
          href={`/admin/analytics?range=${r}`}
          prefetch={false}
          scroll={false}
          aria-current={r === range ? "page" : undefined}
          className={r === range ? "btn-primary" : "btn-secondary"}
        >
          {r === "7d" ? m.range7d : m.range30d}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="flex flex-col gap-10">
      <PlatformStatsSection stats={stats} />
      <section className="flex flex-col gap-4" aria-labelledby="traffic-heading">
        <h2 id="traffic-heading" className="text-xl font-semibold text-fg">{m.trafficHeading}</h2>
        {tabs}
        {result.ok ? (
          <Traffic d={result.data} />
        ) : (
          <p role="alert" className="text-sm text-warning">{result.reason === "not_configured" ? m.notConfigured : m.unavailable}</p>
        )}
      </section>
    </div>
  );
}

function Traffic({ d }: { d: SiteAnalytics }) {
  const perVisit = d.visits > 0 ? (d.pageViews / d.visits).toFixed(1) : "–";

  return (
    <>
      <section className="grid grid-cols-3 gap-3" aria-label={m.totalsLabel}>
        {[
          [m.visits, nf.format(d.visits)],
          [m.pageViews, nf.format(d.pageViews)],
          [m.perVisit, perVisit],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-surface p-4">
            <span className="block text-sm text-fg-muted">{label}</span>
            <strong className="text-2xl tabular-nums text-fg">{value}</strong>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-line bg-surface p-4">
        <h3 className="mb-3 text-base font-semibold text-fg">{m.daily}</h3>
        {d.daily.length === 0 ? (
          <p className="text-sm text-fg-muted">{m.empty}</p>
        ) : (
          <>
            <DailyChart days={d.daily} />
            <details className="mt-3">
              <summary className="cursor-pointer text-sm text-fg-muted">{m.showTable}</summary>
              <table className="mt-2 w-full text-left text-sm">
                <thead>
                  <tr className="text-fg-muted">
                    <th className="py-1 pr-4 font-normal">{m.date}</th>
                    <th className="py-1 pr-4 text-right font-normal">{m.visits}</th>
                    <th className="py-1 text-right font-normal">{m.pageViews}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.daily.map((x) => (
                    <tr key={x.date}>
                      <td className="py-1 pr-4 whitespace-nowrap tabular-nums">{x.date}</td>
                      <td className="py-1 pr-4 text-right tabular-nums">{nf.format(x.visits)}</td>
                      <td className="py-1 text-right tabular-nums text-fg-muted">{nf.format(x.pageViews)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <RankedList title={m.topPages} rows={d.pages} />
        <RankedList title={m.referrers} rows={d.referrers} format={(s) => s || m.noReferrer} />
        <RankedList title={m.countries} rows={d.countries} format={countryLabel} />
        <RankedList title={m.devices} rows={d.devices} format={(s) => s.charAt(0).toUpperCase() + s.slice(1)} />
      </div>

      <p className="text-xs text-fg-muted">{m.footnote(d.from, d.to)}</p>
    </>
  );
}
