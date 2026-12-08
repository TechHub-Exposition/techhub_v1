"use client";
import { messages } from "@/lib/messages/en";
import { isSafeHttpsUrl } from "@/lib/safe-url";
import type { EventDetail, EventPerson, EventScheduleItem } from "./queries";

const f = messages.eventDetail;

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
  const roleLabels: Record<string, string> = {
    speaker: messages.submit.roleSpeaker + "s",
    instructor: messages.submit.roleInstructor + "s",
    judge: messages.submit.roleJudge + "s",
    mentor: messages.submit.roleMentor + "s",
    panelist: messages.submit.rolePanelist + "s",
    host: messages.submit.roleHost + "s",
  };
  const grouped = new Map<string, EventPerson[]>();
  for (const p of people) {
    if (!grouped.has(p.role)) grouped.set(p.role, []);
    grouped.get(p.role)!.push(p);
  }
  return roleOrder
    .filter((r) => grouped.has(r))
    .map((r) => ({ role: r, label: roleLabels[r] ?? r, people: grouped.get(r)! }));
}

function groupScheduleByDayAndTrack(schedule: EventScheduleItem[]): ScheduleByDay[] {
  const byDay = new Map<string, Map<string, EventScheduleItem[]>>();
  for (const item of schedule) {
    const date = item.starts_at.split("T")[0]; // ISO date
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

export function SectionRender({ event }: { event: EventDetail }) {
  const people = event.people ?? [];
  const schedule = event.schedule ?? [];

  const peopleByRole = groupPeopleByRole(people);
  const scheduleByDay = groupScheduleByDayAndTrack(schedule);

  // FR-TYPE-10: hide empty sections
  const hasPeople = people.length > 0;
  const hasSchedule = schedule.length > 0;

  if (!hasPeople && !hasSchedule) {
    return null;
  }

  return (
    <>
      {/* FR-TYPE-10: Schedule renders before People, grouped by day, then track, then time */}
      {hasSchedule && (
        <section className="card flex flex-col gap-3" aria-labelledby="schedule-heading">
          <h2 id="schedule-heading" className="text-lg font-semibold text-fg">
            {f.scheduleHeading}
          </h2>
          {scheduleByDay.map((day) => (
            <div key={day.date} className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-fg">{day.date}</h3>
              {day.tracks.map((track) => (
                <div key={track.name} className="flex flex-col gap-1.5">
                  {track.name && (
                    <h4 className="text-xs font-medium uppercase tracking-wide text-fg-muted">{track.name}</h4>
                  )}
                  {track.items.map((item) => (
                    <div key={item.id} className="flex flex-col gap-1 border-l border-line pl-3">
                      <div className="flex items-baseline gap-2">
                        <time className="text-xs font-mono text-fg-muted">
                          {item.starts_at.split("T")[1]?.slice(0, 5)}
                        </time>
                        <span className="text-sm font-semibold text-fg">{item.title}</span>
                      </div>
                      {item.description && (
                        <PlainText text={item.description} className="text-sm text-fg-muted" />
                      )}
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
              {group.people.map((person) => (
                <div key={person.id} className="flex items-start gap-3">
                  {/* T1.5: photo placeholder; lazy-load when photos ship */}
                  <div className="h-10 w-10 shrink-0 rounded-full bg-surface-2" aria-hidden="true" />
                  <div className="flex flex-col gap-0.5">
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm font-semibold text-fg">{person.name}</span>
                      {person.title && <span className="text-sm text-fg-muted">{person.title}</span>}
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
              ))}
            </div>
          ))}
        </section>
      )}
    </>
  );
}