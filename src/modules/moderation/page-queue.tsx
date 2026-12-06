"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { messages } from "@/lib/messages/en";
import type { Institution } from "@/modules/institutions";
import { approvePageAction, linkPageInstitutionAction, mergePageAction, rejectPageAction } from "./actions";
import type { PageQueueItem } from "./queue";

const m = messages.admin;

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
