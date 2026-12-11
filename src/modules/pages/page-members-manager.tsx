"use client";

import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { messages } from "@/lib/messages/en";
import {
  addPageMemberAction,
  removePageMemberAction,
  startPageTransferAction,
} from "./actions";
import type { PageManageInfo } from "./queries";

const m = messages.pageMembers;

export function PageMembersManager({ page }: { page: PageManageInfo }) {
  const router = useRouter();
  const [handle, setHandle] = useState("");
  const [role, setRole] = useState<"admin" | "owner">("admin");
  const [transferHandle, setTransferHandle] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isOwner = page.myRole === "owner";
  const ownerCount = page.members.filter((member) => member.role === "owner").length;
  const showClubPrompt = page.type === "university_club" && ownerCount < 2;

  function onAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!handle.trim()) return;
    setPending(true);
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await addPageMemberAction({ pageId: page.id, handle, role });
      setPending(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setHandle("");
      setNotice(m.addedNotice);
      router.refresh();
    });
  }

  function onRemove(userId: string) {
    setPending(true);
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await removePageMemberAction({ pageId: page.id, userId });
      setPending(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setNotice(m.removedNotice);
      router.refresh();
    });
  }

  function onTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!transferHandle.trim()) return;
    setPending(true);
    setError(null);
    setNotice(null);
    startTransition(async () => {
      const res = await startPageTransferAction({ pageId: page.id, toHandle: transferHandle });
      setPending(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setTransferHandle("");
      setNotice(m.transferStarted);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {showClubPrompt && (
        <p role="status" className="card border-line-gold text-sm text-fg">
          {m.clubTwoOwnersPrompt}
        </p>
      )}

      {!isOwner && (
        <p className="card text-sm text-fg-muted">{m.adminReadOnlyNotice}</p>
      )}

      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-fg">{m.membersHeading}</h2>
        <ul className="flex flex-col gap-2">
          {page.members.map((member) => (
            <li
              key={member.user_id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line/60 px-3 py-2"
            >
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-sm font-semibold text-fg">
                  {member.display_name ?? member.handle ?? member.user_id}
                </span>
                {member.handle && (
                  <span className="text-xs text-fg-muted">@{member.handle}</span>
                )}
                <span className="text-xs font-medium uppercase tracking-wide text-gold-300">
                  {member.role === "owner" ? m.roleOwner : m.roleAdmin}
                </span>
              </div>
              {isOwner && (
                <button
                  type="button"
                  className="btn-danger"
                  disabled={pending}
                  onClick={() => onRemove(member.user_id)}
                >
                  {m.remove}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isOwner && (
        <form onSubmit={onAdd} className="card flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-fg">{m.addHeading}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[2fr_1fr]">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-fg">
              {m.handleLabel}
              <input
                className="input"
                value={handle}
                placeholder={m.handlePlaceholder}
                onChange={(e) => setHandle(e.target.value)}
                required
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-fg">
              {m.roleLabel}
              <select
                className="input"
                value={role}
                onChange={(e) => setRole(e.target.value as "admin" | "owner")}
              >
                <option value="admin">{m.roleAdmin}</option>
                <option value="owner">{m.roleOwner}</option>
              </select>
            </label>
          </div>
          <button type="submit" className="btn-primary self-start" disabled={pending}>
            {m.addSubmit}
          </button>
        </form>
      )}

      {isOwner && (
        <form onSubmit={onTransfer} className="card flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-fg">{m.transferHeading}</h2>
          <p className="text-xs text-fg-muted">{m.transferHelp}</p>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-fg">
            {m.handleLabel}
            <input
              className="input"
              value={transferHandle}
              placeholder={m.handlePlaceholder}
              onChange={(e) => setTransferHandle(e.target.value)}
              required
            />
          </label>
          <button type="submit" className="btn-secondary self-start" disabled={pending}>
            {m.transferSubmit}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {notice && !error && (
        <p aria-live="polite" className="text-sm text-success">
          {notice}
        </p>
      )}
    </div>
  );
}
