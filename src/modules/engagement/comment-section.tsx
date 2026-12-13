"use client";
import Link from "next/link";
import { startTransition, useEffect, useMemo, useState } from "react";
import { Avatar } from "@/lib/avatar";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { formatEventDateTimeSlt, formatRelativeTime } from "@/lib/format-slt";
import { safeNextPath } from "@/lib/safe-next";
import { messages } from "@/lib/messages/en";
import {
  deleteCommentAction,
  hideCommentAction,
  postCommentAction,
  reportCommentAction,
} from "./actions";
import { commentAuthor, mapCommentRow, type CommentRow, type RawListCommentsRow } from "./comments";
import { COMMENT_REPORT_REASONS, type CommentReportReason } from "./reports";

const m = messages.comments;
const VISIBLE_WHEN_LOGGED_OUT = 3;

/**
 * FR-CMT-1..11: comments on the event detail page. Checks the session itself rather than
 * identity's shared AuthProvider/pending-action replay (see report-button.tsx: a "use client"
 * file outside identity that imports its barrel pulls in identity's server-only files too, and
 * Next refuses to build), and refetches public.list_comments() after any mutation rather than
 * trying to keep a fully accurate local cache of hidden/organiser/admin state.
 */
export function CommentSection({ eventId, initialComments }: { eventId: string; initialComments: CommentRow[] }) {
  const [comments, setComments] = useState(initialComments);
  const [loggedIn, setLoggedIn] = useState<boolean | undefined>(undefined);
  const [myId, setMyId] = useState<string | null>(null);
  const [canModerate, setCanModerate] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const supabase = createBrowserSupabase();
    // The first render comes from the ISR'd event page (up to an hour old); pull the live thread.
    supabase.rpc("list_comments", { p_event_id: eventId }).then(({ data }) => {
      if (!cancelled && data) setComments((data as RawListCommentsRow[]).map(mapCommentRow));
    });
    supabase.auth.getClaims().then(({ data }) => {
      if (cancelled) return;
      const sub = data?.claims?.sub ?? null;
      setLoggedIn(!!sub);
      setMyId(sub);
      if (sub) {
        supabase.rpc("can_moderate_event_comments", { p_event_id: eventId }).then(({ data: can }) => {
          if (!cancelled) setCanModerate(can === true);
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  async function refresh() {
    const { data } = await createBrowserSupabase().rpc("list_comments", { p_event_id: eventId });
    if (data) setComments((data as RawListCommentsRow[]).map(mapCommentRow));
  }

  const topLevel = useMemo(() => comments.filter((c) => c.parent_id === null), [comments]);
  const repliesOf = (id: string) => comments.filter((c) => c.parent_id === id);
  const visibleTopLevel = loggedIn ? topLevel : topLevel.slice(0, VISIBLE_WHEN_LOGGED_OUT);

  return (
    <section className="card flex flex-col gap-4">
      <h2 className="text-lg font-semibold text-fg">{m.sectionHeading}</h2>
      {loggedIn ? (
        <Composer eventId={eventId} parentId={null} onPosted={refresh} />
      ) : loggedIn === false ? (
        <LoginLink />
      ) : null}
      <ul className="flex flex-col gap-4">
        {visibleTopLevel.map((c) => (
          <li key={c.id} className="flex flex-col gap-3">
            <Comment
              row={c}
              eventId={eventId}
              myId={myId}
              canModerate={canModerate}
              loggedIn={loggedIn === true}
              onChanged={refresh}
            />
            {repliesOf(c.id).length > 0 ? (
              <ul className="ml-6 flex flex-col gap-3 border-l border-line pl-4">
                {repliesOf(c.id).map((r) => (
                  <li key={r.id}>
                    <Comment
                      row={r}
                      eventId={eventId}
                      myId={myId}
                      canModerate={canModerate}
                      loggedIn={loggedIn === true}
                      onChanged={refresh}
                      isReply
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
      {loggedIn === false && topLevel.length > VISIBLE_WHEN_LOGGED_OUT ? (
        <p className="text-sm text-fg-muted">
          <LoginLinkInline total={topLevel.length} />
        </p>
      ) : null}
    </section>
  );
}

function loginHref() {
  const target = safeNextPath(window.location.pathname + window.location.search);
  return `/login?next=${encodeURIComponent(target)}`;
}

// Rendered only once loggedIn === false, which the parent only sets from an effect after mount,
// so by the time either of these renders, this is already running client-side - window exists.
function LoginLink() {
  return (
    <Link href={loginHref()} className="nav-link text-sm text-gold-400 underline hover:text-gold-200">
      {m.loginToCommentPrompt}
    </Link>
  );
}

function LoginLinkInline({ total }: { total: number }) {
  return (
    <Link href={loginHref()} className="underline hover:text-gold-200">
      {m.loginPromptBefore} {total} {m.loginPromptAfter}
    </Link>
  );
}

function Composer({
  eventId,
  parentId,
  onPosted,
  onCancel,
}: {
  eventId: string;
  parentId: string | null;
  onPosted: () => void;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit() {
    if (!body.trim()) return;
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await postCommentAction({ eventId, parentId, body });
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setBody("");
      onPosted();
      onCancel?.();
    });
  }

  return (
    <div className="flex flex-col gap-2" data-testid={parentId ? "reply-composer" : "composer"}>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <textarea
        className="input"
        rows={parentId ? 2 : 3}
        maxLength={2000}
        placeholder={parentId ? m.replyPlaceholder : m.composerPlaceholder}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        disabled={pending}
      />
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={pending}>
            {m.cancel}
          </button>
        ) : null}
        <button type="button" className="btn-solid" onClick={submit} disabled={pending || !body.trim()}>
          {pending ? m.posting : m.post}
        </button>
      </div>
    </div>
  );
}

function Comment({
  row,
  eventId,
  myId,
  canModerate,
  loggedIn,
  onChanged,
  isReply = false,
}: {
  row: CommentRow;
  eventId: string;
  myId: string | null;
  canModerate: boolean;
  loggedIn: boolean;
  onChanged: () => void;
  isReply?: boolean;
}) {
  const author = commentAuthor(row);
  const [replying, setReplying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isMine = loggedIn && myId !== null && row.author_id === myId;

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await action();
      setPending(false);
      if (!result.ok) {
        setError(result.error ?? messages.errors.generic);
        return;
      }
      onChanged();
    });
  }

  const name = author.kind === "user" ? author.displayName : author.kind === "deleted-user" ? author.label : null;
  const bodyText = row.deleted ? m.deletedBody : row.hidden ? m.hiddenBody : row.body ?? "";

  const avatarSize = isReply ? 28 : 36;
  // Deleted comments and deleted users get a blank circle, not initials of "Deleted user".
  const avatar = author.kind === "user"
    ? <Avatar src={author.avatarUrl} name={name ?? author.handle} size={avatarSize} className="app-avatar-round" />
    : <span className="app-avatar app-avatar-round" style={{ width: avatarSize, height: avatarSize }} aria-hidden="true" />;

  return (
    <div className="comment-item">
      {author.kind === "user" ? <Link href={`/u/${author.handle}`} tabIndex={-1} aria-hidden="true">{avatar}</Link> : avatar}
      <div className="comment-item-body">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {author.kind === "user" ? (
          <Link href={`/u/${author.handle}`} className="font-medium text-fg hover:underline">
            {name}
          </Link>
        ) : (
          <span className="font-medium text-fg-muted">{name}</span>
        )}
        {row.is_organiser ? (
          <span className="rounded-full bg-gold-400/15 px-2 py-0.5 text-xs font-medium text-gold-200">
            {m.organiserBadge}
          </span>
        ) : null}
        {row.is_admin ? (
          <span className="rounded-full bg-danger/15 px-2 py-0.5 text-xs font-medium text-danger">{m.adminBadge}</span>
        ) : null}
        <span className="text-xs text-fg-muted" title={formatEventDateTimeSlt(row.created_at)}>
          {formatRelativeTime(row.created_at)}
        </span>
      </div>
      <p className={row.deleted || row.hidden ? "text-sm italic text-fg-muted" : "text-sm text-fg"}>{bodyText}</p>
      {!row.deleted ? (
        <div className="flex flex-wrap gap-3 text-xs text-fg-muted">
          {!isReply && loggedIn ? (
            <button type="button" className="underline hover:text-fg" onClick={() => setReplying((v) => !v)}>
              {m.reply}
            </button>
          ) : null}
          {loggedIn ? (
            <button type="button" className="underline hover:text-fg" onClick={() => setReporting((v) => !v)}>
              {m.report}
            </button>
          ) : null}
          {canModerate && !row.hidden ? (
            <button
              type="button"
              className="underline hover:text-fg"
              disabled={pending}
              onClick={() => run(() => hideCommentAction({ commentId: row.id }))}
            >
              {m.hide}
            </button>
          ) : null}
          {isMine ? (
            <button
              type="button"
              className="underline hover:text-fg"
              disabled={pending}
              onClick={() => run(() => deleteCommentAction({ commentId: row.id }))}
            >
              {m.delete}
            </button>
          ) : null}
        </div>
      ) : null}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      {replying ? (
        <div className="mt-2">
          <Composer eventId={eventId} parentId={row.id} onPosted={onChanged} onCancel={() => setReplying(false)} />
        </div>
      ) : null}
      {reporting ? (
        <CommentReportForm commentId={row.id} onDone={() => setReporting(false)} />
      ) : null}
      </div>
    </div>
  );
}

function CommentReportForm({ commentId, onDone }: { commentId: string; onDone: () => void }) {
  const [reason, setReason] = useState<CommentReportReason>("spam");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  function submit() {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await reportCommentAction({ commentId, reason, note: note.trim() || undefined });
      setPending(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(true);
    });
  }

  if (done) {
    return <p className="mt-2 text-xs text-fg-muted">{m.reportSubmitted}</p>;
  }

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg border border-line p-3" data-testid="comment-report-form">
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      <fieldset className="flex flex-col gap-1">
        {COMMENT_REPORT_REASONS.map((r) => (
          <label key={r} className="flex items-center gap-2 text-xs text-fg">
            <input type="radio" name={`comment-report-${commentId}`} checked={reason === r} onChange={() => setReason(r)} disabled={pending} />
            {m.reasons[r]}
          </label>
        ))}
      </fieldset>
      <textarea
        className="input text-sm"
        rows={2}
        maxLength={500}
        placeholder={m.notePlaceholder}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        disabled={pending}
      />
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onDone} disabled={pending}>
          {m.cancel}
        </button>
        <button type="button" className="btn-solid" onClick={submit} disabled={pending}>
          {m.report}
        </button>
      </div>
    </div>
  );
}
