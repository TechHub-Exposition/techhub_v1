"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { messages } from "@/lib/messages/en";
import "./daily-chart.css";

type Day = { date: string; visits: number; pageViews: number };

const m = messages.admin.analytics;
const HEIGHT = 240;
const PAD = { top: 12, right: 96, bottom: 28, left: 36 };
const nf = new Intl.NumberFormat("en-US");
const dayFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const fmtDay = (iso: string) => dayFmt.format(new Date(`${iso}T00:00:00Z`));

/** 1-2-5 step so the axis shows 3-5 round gridlines. */
function niceMax(max: number): { top: number; step: number } {
  const raw = Math.max(1, max) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? 10 * mag;
  return { top: Math.ceil(Math.max(1, max) / step) * step, step: Math.max(1, step) };
}

/** Line chart of visits and page views per UTC day (FR-ADM-14). Values also in the table below. */
export function DailyChart({ days }: { days: Day[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const series = [
    { key: "visits" as const, label: m.visits, color: "var(--series-1)" },
    { key: "pageViews" as const, label: m.pageViews, color: "var(--series-2)" },
  ];
  const { top, step } = niceMax(Math.max(...days.map((d) => Math.max(d.visits, d.pageViews))));
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (days.length === 1 ? plotW / 2 : (i / (days.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  // At most ~6 date labels, always the first and last day.
  const every = Math.max(1, Math.ceil(days.length / 6));
  const xLabels = days.map((_, i) => i).filter((i) => i === days.length - 1 || (i % every === 0 && days.length - 1 - i >= every / 2));

  // End labels, nudged apart when the two last values sit close together.
  const last = days.length - 1;
  const ends = series.map((s) => ({ ...s, value: days[last][s.key], y: y(days[last][s.key]) })).sort((a, b) => a.y - b.y);
  if (ends[1].y - ends[0].y < 16) {
    const mid = (ends[0].y + ends[1].y) / 2;
    ends[0].y = mid - 8;
    ends[1].y = mid + 8;
  }

  function onPointer(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * width;
    const i = days.length === 1 ? 0 : Math.round(((px - PAD.left) / plotW) * (days.length - 1));
    setActive(Math.min(last, Math.max(0, i)));
  }
  function onKey(e: KeyboardEvent<SVGSVGElement>) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const delta = e.key === "ArrowRight" ? 1 : -1;
      setActive((a) => Math.min(last, Math.max(0, (a ?? (delta > 0 ? -1 : last + 1)) + delta)));
    } else if (e.key === "Escape") setActive(null);
  }

  const tipLeft = active === null ? 0 : Math.min(Math.max(x(active) - 72, 0), width - 160);

  return (
    <div className="daily-chart flex flex-col gap-3">
      <div className="daily-chart-legend" aria-hidden="true">
        {series.map((s) => (
          <span key={s.key}><i className="daily-chart-key" style={{ background: s.color }} />{s.label}</span>
        ))}
      </div>
      <div ref={wrap} className="daily-chart-plot">
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          height={HEIGHT}
          role="img"
          aria-label={m.chartLabel(days.length)}
          tabIndex={0}
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setActive(null)}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={PAD.left} x2={PAD.left + plotW} y1={y(t)} y2={y(t)} />
              <text className="axis-label" x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end">{nf.format(t)}</text>
            </g>
          ))}
          {xLabels.map((i) => (
            <text key={i} className="axis-label" x={x(i)} y={HEIGHT - 8} textAnchor={i === 0 && days.length > 1 ? "start" : i === last && days.length > 1 ? "end" : "middle"}>
              {fmtDay(days[i].date)}
            </text>
          ))}
          {active !== null && <line className="crosshair" x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} />}
          {series.map((s) => (
            <path key={s.key} className="line" stroke={s.color} d={days.map((d, i) => `${i ? "L" : "M"}${x(i)},${y(d[s.key])}`).join("")} />
          ))}
          {series.map((s) => {
            const i = active ?? last;
            return <circle key={s.key} className="marker" cx={x(i)} cy={y(days[i][s.key])} r={4} fill={s.color} />;
          })}
          {ends.map((s) => (
            <text key={s.key} className="end-label" x={x(last) + 10} y={s.y} dy="0.32em">
              {nf.format(s.value)} {s.label}
            </text>
          ))}
        </svg>
        {active !== null && (
          <div className="daily-chart-tooltip" style={{ left: tipLeft }} role="status">
            <div className="mb-1">{fmtDay(days[active].date)}</div>
            {series.map((s) => (
              <div key={s.key}>
                <i className="daily-chart-key" style={{ background: s.color }} />
                <strong>{nf.format(days[active][s.key])}</strong>
                {s.label}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
