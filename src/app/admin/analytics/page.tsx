import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { messages } from "@/lib/messages/en";
import { ANALYTICS_RANGES, getSiteAnalytics, type AnalyticsRange, type Ranked } from "@/modules/analytics";
import { isCurrentUserAdmin } from "@/modules/identity";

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
  const max = Math.max(1, ...rows.map((r) => r.visits));
  return (
    <section className="rounded-xl border border-line bg-surface p-4">
      <h2 className="mb-3 text-base font-semibold text-fg">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-fg-muted">{m.empty}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.label} className="relative flex items-baseline justify-between gap-3 text-sm">
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 rounded bg-gold-400/15"
                style={{ width: `${(r.visits / max) * 100}%` }}
              />
              <span className="relative truncate px-2 py-0.5 text-fg">{format(r.label)}</span>
              <span className="relative tabular-nums text-fg-muted">{nf.format(r.visits)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// FR-ADM-11. Checks admin itself: the layout's check runs in parallel with this page, and the data
// here comes from a server credential, not from Postgres under RLS.
export default async function AdminAnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  if (!(await isCurrentUserAdmin())) notFound();

  const { range: raw } = await searchParams;
  const range: AnalyticsRange = raw === "30d" ? "30d" : "7d";
  const result = await getSiteAnalytics(range);

  const tabs = (
    <nav className="flex gap-2" aria-label={messages.admin.analyticsTab}>
      {(Object.keys(ANALYTICS_RANGES) as AnalyticsRange[]).map((r) => (
        <Link
          key={r}
          href={`/admin/analytics?range=${r}`}
          prefetch={false}
          aria-current={r === range ? "page" : undefined}
          className={r === range ? "btn-primary" : "btn-secondary"}
        >
          {r === "7d" ? m.range7d : m.range30d}
        </Link>
      ))}
    </nav>
  );

  if (!result.ok) {
    return (
      <div className="flex flex-col gap-4">
        {tabs}
        <p role="alert" className="text-sm text-warning">{result.reason === "not_configured" ? m.notConfigured : m.unavailable}</p>
      </div>
    );
  }

  const d = result.data;
  const perVisit = d.visits > 0 ? (d.pageViews / d.visits).toFixed(1) : "–";
  const maxDaily = Math.max(1, ...d.daily.map((x) => x.visits));

  return (
    <div className="flex flex-col gap-4">
      {tabs}
      <section className="grid grid-cols-3 gap-3" aria-label={messages.admin.analyticsTab}>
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
        <h2 className="mb-3 text-base font-semibold text-fg">{m.daily}</h2>
        {d.daily.length === 0 ? (
          <p className="text-sm text-fg-muted">{m.empty}</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-fg-muted">
                <th className="py-1 pr-4 font-normal">{m.date}</th>
                <th className="w-full py-1 pr-4 font-normal"><span className="sr-only">{m.visits}</span></th>
                <th className="py-1 pr-4 text-right font-normal">{m.visits}</th>
                <th className="py-1 text-right font-normal">{m.pageViews}</th>
              </tr>
            </thead>
            <tbody>
              {d.daily.map((x) => (
                <tr key={x.date}>
                  <td className="py-1 pr-4 whitespace-nowrap tabular-nums">{x.date}</td>
                  <td className="py-1 pr-4" aria-hidden="true">
                    <span className="block h-2 rounded bg-gold-400" style={{ width: `${(x.visits / maxDaily) * 100}%` }} />
                  </td>
                  <td className="py-1 pr-4 text-right tabular-nums">{nf.format(x.visits)}</td>
                  <td className="py-1 text-right tabular-nums text-fg-muted">{nf.format(x.pageViews)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <RankedList title={m.topPages} rows={d.pages} />
        <RankedList title={m.referrers} rows={d.referrers} format={(s) => s || m.noReferrer} />
        <RankedList title={m.countries} rows={d.countries} format={countryLabel} />
        <RankedList title={m.devices} rows={d.devices} format={(s) => s.charAt(0).toUpperCase() + s.slice(1)} />
      </div>

      <p className="text-xs text-fg-muted">{m.footnote(d.from, d.to)}</p>
    </div>
  );
}
