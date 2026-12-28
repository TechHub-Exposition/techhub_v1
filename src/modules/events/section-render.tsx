import { publicEnv } from "@/lib/env";
import { formatEventDateTimeSlt, formatSltDateKey, formatSltDayHeading, formatSltTime } from "@/lib/format-slt";
import { messages } from "@/lib/messages/en";
import { isSafeHttpsUrl } from "@/lib/safe-url";
import type { EventDetail, EventOrg, EventPerson, EventScheduleItem } from "./queries";

const f = messages.eventDetail;
const s = messages.submit;

function storageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const base = publicEnv().NEXT_PUBLIC_SUPABASE_URL;
  return base ? `${base}/storage/v1/object/public/${path}` : null;
}

/** Organised schedule grouped by day, then track. */
export type ScheduleByDay = {
  date: string; // YYYY-MM-DD in SLT
  tracks: { name: string; items: EventScheduleItem[] }[];
};

/** People grouped by role. */
export type PeopleByRole = {
  role: string;
  label: string;
  people: EventPerson[];
};

function groupPeopleByRole(people: EventPerson[]): PeopleByRole[] {
  const roleOrder = ["speaker", "instructor", "judge", "mentor", "panelist", "host"];
  const grouped = new Map<string, EventPerson[]>();
  for (const p of people) {
    if (!grouped.has(p.role)) grouped.set(p.role, []);
    grouped.get(p.role)!.push(p);
  }
  return roleOrder
    .filter((r) => grouped.has(r))
    .map((r) => ({ role: r, label: f.roleHeadings[r] ?? r, people: grouped.get(r)! }));
}

function groupScheduleByDayAndTrack(schedule: EventScheduleItem[]): ScheduleByDay[] {
  const byDay = new Map<string, Map<string, EventScheduleItem[]>>();
  for (const item of schedule) {
    const date = formatSltDateKey(item.starts_at);
    if (!byDay.has(date)) byDay.set(date, new Map());
    const track = item.track ?? "";
    if (!byDay.get(date)!.has(track)) byDay.get(date)!.set(track, []);
    byDay.get(date)!.get(track)!.push(item);
  }
  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, tracks]) => ({
      date,
      tracks: Array.from(tracks.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, items]) => ({ name, items: items.sort((a, b) => a.starts_at.localeCompare(b.starts_at)) })),
    }));
}

/** FR-TYPE-7: plain text only - React escapes it, no markdown, no auto-links. */
function PlainText({ text, className }: { text: string; className?: string }) {
  return <p className={className}>{text}</p>;
}

function groupOrgsByKind(orgs: EventOrg[]): { kind: string; label: string; orgs: EventOrg[] }[] {
  const order = ["sponsor", "partner", "exhibitor"];
  const grouped = new Map<string, EventOrg[]>();
  for (const o of orgs) {
    if (!grouped.has(o.kind)) grouped.set(o.kind, []);
    grouped.get(o.kind)!.push(o);
  }
  return order
    .filter((k) => grouped.has(k))
    .map((k) => ({ kind: k, label: f.orgKindHeadings[k] ?? k, orgs: grouped.get(k)! }));
}

function formatDetailEntries(details: Record<string, unknown> | undefined): {
  key: string;
  label: string;
  text?: string;
  href?: string;
}[] {
  if (!details) return [];
  const entries: { key: string; label: string; text?: string; href?: string }[] = [];
  const yesNo = (v: unknown) => (v === true ? s.detailYes : v === false ? s.detailNo : undefined);

  const map: Record<string, { label: string; format?: (v: unknown) => string | undefined; isUrl?: boolean }> = {
    level: { label: s.detailLevel, format: (v) => s.detailLevelOptions[String(v)] ?? String(v) },
    prerequisites: { label: s.detailPrerequisites },
    what_to_bring: { label: s.detailWhatToBring },
    team_size_min: { label: s.detailTeamSizeMin },
    team_size_max: { label: s.detailTeamSizeMax },
    eligibility: { label: s.detailEligibility },
    submission_deadline: { label: s.detailSubmissionDeadline, format: (v) => formatEventDateTimeSlt(String(v)) },
    audience: { label: s.detailAudience },
    cv_required: { label: s.detailCvRequired, format: yesNo },
    platform: { label: s.detailPlatform },
    stage: { label: s.detailStage, format: (v) => s.detailStageOptions[String(v)] ?? String(v) },
    investor_judging: { label: s.detailInvestorJudging, format: yesNo },
    ctf_format: { label: s.detailCtfFormat, format: (v) => s.detailCtfFormatOptions[String(v)] ?? String(v) },
    platform_url: { label: s.detailPlatformUrl, isUrl: true },
    dataset_provided: { label: s.detailDatasetProvided, format: yesNo },
    hardware: { label: s.detailHardware, format: (v) => s.detailHardwareOptions[String(v)] ?? String(v) },
    rules_url: { label: s.detailRulesUrl, isUrl: true },
  };

  for (const [key, val] of Object.entries(details)) {
    if (val === undefined || val === null || val === "") continue;
    const spec = map[key];
    if (!spec) continue;
    if (spec.isUrl) {
      if (isSafeHttpsUrl(String(val))) {
        entries.push({ key, label: spec.label, href: String(val) });
      }
    } else {
      const text = spec.format ? spec.format(val) : String(val);
      if (text) entries.push({ key, label: spec.label, text });
    }
  }
  return entries;
}

export function SectionRender({ event }: { event: EventDetail }) {
  const people = event.people ?? [];
  const schedule = event.schedule ?? [];
  const orgs = event.orgs ?? [];
  const prizes = event.prizes ?? [];
  const faqs = event.faqs ?? [];
  const detailEntries = formatDetailEntries(event.details);

  const peopleByRole = groupPeopleByRole(people);
  const scheduleByDay = groupScheduleByDayAndTrack(schedule);
  const orgsByKind = groupOrgsByKind(orgs);

  // FR-TYPE-10: hide empty sections
  const hasPeople = people.length > 0;
  const hasSchedule = schedule.length > 0;
  const hasOrgs = orgs.length > 0;
  const hasPrizes = prizes.length > 0;
  const hasFaqs = faqs.length > 0;
  const hasDetails = detailEntries.length > 0;

  if (!hasPeople && !hasSchedule && !hasOrgs && !hasPrizes && !hasFaqs && !hasDetails) {
    return null;
  }

  return (
    <>
      {hasDetails && (
        <section className="card flex flex-col gap-3" aria-labelledby="details-heading">
          <h2 id="details-heading" className="text-lg font-semibold text-fg">
            {f.detailsHeading}
          </h2>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {detailEntries.map((entry) => (
              <div key={entry.key} className="flex flex-col gap-0.5">
                <dt className="text-xs font-medium text-fg-muted">{entry.label.replace(/\s*\([^)]*\)$/, "")}</dt>
                <dd className="text-sm text-fg">
                  {entry.href ? (
                    <a
                      href={entry.href}
                      target="_blank"
                      rel="noopener noreferrer nofollow ugc"
                      className="text-gold-400 underline hover:text-gold-200"
                    >
                      {entry.href}
                    </a>
                  ) : (
                    entry.text
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {/* FR-TYPE-10: Schedule renders before People, grouped by day, then track, then time */}
      {hasSchedule && (
        <section className="card flex flex-col gap-3" aria-labelledby="schedule-heading">
          <h2 id="schedule-heading" className="text-lg font-semibold text-fg">
            {f.scheduleHeading}
          </h2>
          {scheduleByDay.map((day) => (
            <div key={day.date} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-fg">{formatSltDayHeading(day.date)}</h3>
              {day.tracks.map((track) => (
                <div key={track.name} className="flex flex-col gap-1.5">
                  {track.name && (
                    <h4 className="text-xs font-medium uppercase tracking-wide text-fg-muted">{track.name}</h4>
                  )}
                  {track.items.map((item) => (
                    <div key={item.id} className="flex flex-col gap-1 border-l border-line pl-3">
                      <div className="flex items-baseline gap-2">
                        <time className="shrink-0 text-xs font-mono text-fg-muted">
                          {formatSltTime(item.starts_at)}
                        </time>
                        <span className="min-w-0 text-sm font-semibold text-fg">{item.title}</span>
                      </div>
                      {item.description && (
                        <PlainText text={item.description} className="text-sm text-fg-muted" />
                      )}
                      {item.person_ids.length > 0 && <div className="event-schedule-people">{item.person_ids.map((id) => people.find((person) => person.id === id)).filter((person): person is EventPerson => Boolean(person)).map((person) => <span key={person.id}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>{person.name}</span>)}</div>}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {/* FR-TYPE-10: People grouped by role, photos lazy-loaded (T1.5) */}
      {hasPeople && (
        <section className="card flex flex-col gap-3" aria-labelledby="people-heading">
          <h2 id="people-heading" className="text-lg font-semibold text-fg">
            {f.peopleHeading}
          </h2>
          {peopleByRole.map((group) => (
            <div key={group.role} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-fg">{group.label}</h3>
              {group.people.map((person) => {
                const photoUrl = storageUrl(person.photo_path);
                return (
                  <div key={person.id} className="flex items-start gap-3">
                    {photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={photoUrl}
                        alt={person.name}
                        width={40}
                        height={40}
                        loading="lazy"
                        className="h-10 w-10 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="event-person-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><circle cx="12" cy="8" r="3.5" /><path d="M5 20a7 7 0 0 1 14 0" /></svg></div>
                    )}
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex items-baseline gap-2">
                        <span className="min-w-0 text-sm font-semibold text-fg">{person.name}</span>
                        {person.title && <span className="min-w-0 text-sm text-fg-muted">{person.title}</span>}
                      </div>
                      {isSafeHttpsUrl(person.link_url) && (
                        <a
                          href={person.link_url}
                          target="_blank"
                          rel="noopener noreferrer nofollow ugc"
                          className="text-xs text-gold-400 underline hover:text-gold-200"
                        >
                          {person.link_url}
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </section>
      )}

      {hasOrgs && (
        <section className="card flex flex-col gap-3" aria-labelledby="orgs-heading">
          <h2 id="orgs-heading" className="text-lg font-semibold text-fg">
            {f.orgsHeading}
          </h2>
          {orgsByKind.map((group) => (
            <div key={group.kind} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-fg">{group.label}</h3>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {group.orgs.map((org) => {
                  const logoUrl = storageUrl(org.logo_path);
                  return (
                    <div key={org.id} className="flex items-start gap-3 rounded-lg border border-line/60 p-3">
                      {logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={logoUrl}
                          alt={org.name}
                          width={40}
                          height={40}
                          loading="lazy"
                          className="h-10 w-10 shrink-0 rounded object-cover"
                        />
                      ) : (
                        <div className="h-10 w-10 shrink-0 rounded bg-surface-2" aria-hidden="true" />
                      )}
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="min-w-0 text-sm font-semibold text-fg">{org.name}</span>
                          {org.tier_label && (
                            <span className="min-w-0 text-xs text-fg-muted">{org.tier_label}</span>
                          )}
                        </div>
                        {(org.booth || org.slot_starts_at) && (
                          <p className="text-xs text-fg-muted">
                            {[
                              org.booth,
                              org.slot_starts_at ? formatEventDateTimeSlt(org.slot_starts_at) : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                        {isSafeHttpsUrl(org.link_url) && (
                          <a
                            href={org.link_url}
                            target="_blank"
                            rel="noopener noreferrer nofollow ugc"
                            className="text-xs text-gold-400 underline hover:text-gold-200"
                          >
                            {org.link_url}
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {hasPrizes && (
        <section className="card flex flex-col gap-3" aria-labelledby="prizes-heading">
          <h2 id="prizes-heading" className="text-lg font-semibold text-fg">
            {f.prizesHeading}
          </h2>
          <div className="flex flex-col gap-2">
            {prizes.map((prize) => (
              <div key={prize.id} className="flex flex-col gap-0.5 border-l border-line pl-3">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="min-w-0 text-sm font-semibold text-fg">{prize.place_label}</span>
                  {prize.amount_lkr !== null && (
                    <span className="text-sm font-mono text-gold-400">
                      LKR {prize.amount_lkr.toLocaleString("en-LK")}
                    </span>
                  )}
                </div>
                {prize.description && (
                  <PlainText text={prize.description} className="text-sm text-fg-muted" />
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {hasFaqs && (
        <section className="card flex flex-col gap-3" aria-labelledby="faqs-heading">
          <h2 id="faqs-heading" className="text-lg font-semibold text-fg">
            {f.faqsHeading}
          </h2>
          <div className="flex flex-col gap-3">
            {faqs.map((item) => (
              <div key={item.id} className="flex flex-col gap-1 border-l border-line pl-3">
                <div className="flex items-baseline gap-2">
                  <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-fg-muted">
                    {f.faqKindLabels[item.kind] ?? item.kind}
                  </span>
                  <span className="min-w-0 text-sm font-semibold text-fg">{item.question}</span>
                </div>
                {item.answer && (
                  <PlainText text={item.answer} className="text-sm text-fg-muted" />
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
