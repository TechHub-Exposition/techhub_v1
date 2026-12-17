"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import type { Institution } from "@/modules/institutions";
import {
  approvePageAction,
  approvePageEditAction,
  linkPageInstitutionAction,
  mergePageAction,
  rejectPageAction,
  rejectPageEditAction,
} from "./actions";
import type { PageQueueItem } from "./queue";

const m = messages.admin;
const fieldLabel = messages.pageEdit.fieldLabels;

function liveValue(item: PageQueueItem, key: string): unknown {
  switch (key) {
    case "name":
      return item.name;
    case "handle":
      return item.handle;
    case "type":
      return item.type;
    case "logo_path":
      return item.logoPath;
    case "links":
      return item.links;
    case "contact_email":
      return item.contactEmail;
    default:
      return null;
  }
}

/** Plain text only: proposed values are user content (AGENTS.md rule 8), never HTML. */
function ProposalValue({ field, value }: { field: string; value: unknown }) {
  if (value === null || value === undefined || value === "") return <span className="text-fg-muted">—</span>;
  if (field === "logo_path" && typeof value === "string") {
    const src = `${publicEnv().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${value}`;
    // eslint-disable-next-line @next/next/no-img-element -- images.unoptimized (AGENTS.md Workers constraints)
    return <img src={src} alt="" width={48} height={48} className="rounded-full object-cover" />;
  }
  if (field === "links" && typeof value === "object") {
    const entries = Object.entries(value as Record<string, string>).filter(([, url]) => url);
    if (entries.length === 0) return <span className="text-fg-muted">—</span>;
    return (
      <ul className="flex flex-col gap-0.5">
        {entries.map(([key, url]) => (
          <li key={key} className="break-all">
            {key}: {url}
          </li>
        ))}
      </ul>
    );
  }
  return <span className="break-all">{String(value)}</span>;
}

function PageCard({
  item,
  institutions,
  allPages,
}: {
  item: PageQueueItem;
  institutions: Institution[];
  allPages: PageQueueItem[];
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [mergeTarget, setMergeTarget] = useState("");
  const [editReason, setEditReason] = useState("");

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await action();
      setPending(false);
      if (!result.ok) setError(result.error ?? messages.errors.generic);
      else router.refresh();
    });
  }

  return (
    <div className="card flex flex-col gap-3" data-testid="admin-page-card">
      <div>
        <h3 className="text-lg font-semibold text-fg">{item.name}</h3>
        <p className="text-sm text-fg-muted">
          /{item.handle} · {item.type} · {item.status}
        </p>
      </div>
      <p className="text-sm text-fg">{item.description}</p>
      <p className="text-sm text-fg-muted">{m.owner}: {item.ownerHandle ?? "—"}</p>

      {error && <p className="text-sm text-danger">{error}</p>}

      {item.proposed ? (
        <div className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3" data-testid="admin-page-edit">
          <div>
            <h4 className="font-semibold text-fg">{m.pageEditHeading}</h4>
            <p className="text-xs text-fg-muted">{m.pageEditIntro}</p>
          </div>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-fg-muted">
                <th className="pr-3 font-normal">{m.pageEditField}</th>
                <th className="pr-3 font-normal">{m.pageEditLive}</th>
                <th className="font-normal">{m.pageEditProposed}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(item.proposed).map(([field, value]) => (
                <tr key={field} className="align-top">
                  <td className="pr-3 text-fg-muted">{fieldLabel[field] ?? field}</td>
                  <td className="pr-3 text-fg">
                    <ProposalValue field={field} value={liveValue(item, field)} />
                  </td>
                  <td className="text-fg">
                    <ProposalValue field={field} value={value} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-end gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={pending}
              onClick={() => run(() => approvePageEditAction({ pageId: item.id }))}
            >
              {m.approvePageEdit}
            </button>
            <input
              className="input"
              placeholder={m.reasonLabel}
              value={editReason}
              onChange={(ev) => setEditReason(ev.target.value)}
              disabled={pending}
            />
            <button
              type="button"
              className="btn-danger"
              disabled={pending}
              onClick={() => {
                if (editReason.trim().length < 3) {
                  setError(m.reasonRequired);
                  return;
                }
                run(() => rejectPageEditAction({ pageId: item.id, reason: editReason }));
              }}
            >
              {m.rejectPageEdit}
            </button>
          </div>
        </div>
      ) : null}

      {item.status === "pending" && (
        <div className="flex flex-wrap items-end gap-2">
          <button
            type="button"
            className="btn-primary"
            disabled={pending}
            onClick={() => run(() => approvePageAction({ pageId: item.id }))}
          >
            {m.approve}
          </button>
          <input
            className="input"
            placeholder={m.reasonLabel}
            value={reason}
            onChange={(ev) => setReason(ev.target.value)}
            disabled={pending}
          />
          <button
            type="button"
            className="btn-danger"
            disabled={pending}
            onClick={() => {
              if (!reason.trim()) {
                setError(m.reasonRequired);
                return;
              }
              run(() => rejectPageAction({ pageId: item.id, reason }));
            }}
          >
            {m.reject}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
        <select
          className="input"
          value={item.institutionId ?? ""}
          disabled={pending}
          onChange={(ev) =>
            run(() =>
              linkPageInstitutionAction({ pageId: item.id, institutionId: ev.target.value || null }),
            )
          }
        >
          <option value="">{m.noInstitution}</option>
          {institutions.map((inst) => (
            <option key={inst.id} value={inst.id}>
              {inst.name}
            </option>
          ))}
        </select>
        <span className="text-sm text-fg-muted">{m.linkInstitution}</span>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <select
          className="input"
          value={mergeTarget}
          disabled={pending}
          onChange={(ev) => setMergeTarget(ev.target.value)}
        >
          <option value="">{m.mergeInto}</option>
          {allPages
            .filter((page) => page.id !== item.id)
            .map((page) => (
              <option key={page.id} value={page.id}>
                {page.name} (/{page.handle})
              </option>
            ))}
        </select>
        <button
          type="button"
          className="btn-secondary"
          disabled={pending || !mergeTarget}
          onClick={() => run(() => mergePageAction({ fromId: item.id, toId: mergeTarget }))}
        >
          {m.merge}
        </button>
      </div>
    </div>
  );
}

/** FR-ADM-5: pages awaiting approval, plus merge and institution linking. */
export function PageQueue({ items, institutions }: { items: PageQueueItem[]; institutions: Institution[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-fg-muted">{m.emptyPages}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {items.map((item) => (
        <PageCard key={item.id} item={item} institutions={institutions} allPages={items} />
      ))}
    </div>
  );
}
