"use client";
import Link from "next/link";
import { startTransition, useState } from "react";
import { messages } from "@/lib/messages/en";
import { adminFindPageOwnersAction, adminReassignPageOwnerAction, type AdminPageOwners } from "./actions";

const m = messages.admin;
const roles = { owner: messages.pageMembers.roleOwner, admin: messages.pageMembers.roleAdmin };

function memberLabel(member: AdminPageOwners["members"][number]): string {
  const handle = member.handle ? `@${member.handle}` : messages.comments.deletedUser;
  return member.displayName ? `${member.displayName} (${handle})` : handle;
}

/**
 * FR-PAGE-13: a Techhub admin replaces a page owner who left without handing the page over.
 * Postgres (public.admin_reassign_page_owner) enforces admin, the reason and "never ownerless".
 */
export function AdminPageOwnerForm() {
  const [handle, setHandle] = useState("");
  const [page, setPage] = useState<AdminPageOwners | null>(null);
  const [fromUserId, setFromUserId] = useState("");
  const [toHandle, setToHandle] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function load(pageHandle: string, keepDone = false) {
    setBusy(true);
    setError(null);
    if (!keepDone) setDone(false);
    startTransition(async () => {
      const result = await adminFindPageOwnersAction({ handle: pageHandle });
      setBusy(false);
      if (!result.ok) {
        setPage(null);
        setError(result.error);
        return;
      }
      setPage(result.page);
      const owners = result.page.members.filter((member) => member.role === "owner");
      setFromUserId(owners.length === 1 ? owners[0].userId : "");
    });
  }

  function reassign() {
    if (!page) return;
    setBusy(true);
    setError(null);
    setDone(false);
    startTransition(async () => {
      const result = await adminReassignPageOwnerAction({
        pageId: page.id,
        fromUserId,
        toHandle: toHandle.trim(),
        reason,
      });
      setBusy(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setToHandle("");
      setReason("");
      setDone(true);
      load(page.handle, true);
    });
  }

  const owners = page?.members.filter((member) => member.role === "owner") ?? [];

  return (
    <section className="card flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-fg">{m.reassignOwnerHeading}</h2>
      <p className="text-sm text-fg-muted">{m.reassignOwnerHelp}</p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (handle.trim()) load(handle.trim());
        }}
      >
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold text-fg" htmlFor="reassign-page-handle">
            {m.reassignFindLabel}
          </label>
          <input
            id="reassign-page-handle"
            className="input"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            disabled={busy}
          />
        </div>
        <button type="submit" className="btn-secondary" disabled={busy || !handle.trim()}>
          {m.reassignFindSubmit}
        </button>
      </form>

      {page && (
        <form
          className="flex flex-col gap-3 border-t border-line pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            reassign();
          }}
        >
          <p className="text-sm text-fg">
            <Link href={`/p/${page.handle}`} prefetch={false} className="font-semibold underline">
              {page.name}
            </Link>{" "}
            <span className="text-fg-muted">/p/{page.handle}</span>
          </p>
          <fieldset className="flex flex-col gap-1.5" disabled={busy}>
            <legend className="text-sm font-semibold text-fg">{m.reassignOwnersLabel}</legend>
            {owners.map((owner) => (
              <label key={owner.userId} className="flex items-center gap-2 text-sm text-fg">
                <input
                  type="radio"
                  name="reassign-from"
                  value={owner.userId}
                  checked={fromUserId === owner.userId}
                  onChange={() => setFromUserId(owner.userId)}
                />
                {memberLabel(owner)}
              </label>
            ))}
          </fieldset>
          {page.members.some((member) => member.role === "admin") && (
            <p className="text-sm text-fg-muted">
              {m.reassignMembersLabel}:{" "}
              {page.members
                .filter((member) => member.role === "admin")
                .map((member) => `${memberLabel(member)} · ${roles[member.role]}`)
                .join(", ")}
            </p>
          )}
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-fg" htmlFor="reassign-to-handle">
              {m.reassignToHandleLabel}
            </label>
            <input
              id="reassign-to-handle"
              className="input max-w-xs"
              value={toHandle}
              onChange={(e) => setToHandle(e.target.value)}
              disabled={busy}
              aria-describedby="reassign-to-handle-help"
            />
            <p id="reassign-to-handle-help" className="text-xs text-fg-muted">
              {m.reassignToHandleHelp}
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-fg" htmlFor="reassign-reason">
              {m.reassignReasonLabel}
            </label>
            <textarea
              id="reassign-reason"
              className="input"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={busy}
            />
          </div>
          <button
            type="submit"
            className="btn-secondary self-start"
            disabled={busy || !fromUserId || !toHandle.trim() || reason.trim().length < 3}
          >
            {m.reassignSubmit}
          </button>
        </form>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      {done && <p className="text-sm text-success">{m.reassignDone}</p>}
    </section>
  );
}
