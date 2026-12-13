import Link from "next/link";
import { messages } from "@/lib/messages/en";
import type { MyOrganiserRequest } from "./organiser";

const o = messages.organiser;

/**
 * FR-ORG-3: shown instead of the Submit event or Create page form to an account that may not use
 * it. Explains the two ways in: an organiser account, or being added as a page admin.
 */
export function PublishingNotice({
  kind,
  request,
  hasPages = false,
}: {
  kind: "event" | "page";
  request: MyOrganiserRequest | null;
  hasPages?: boolean;
}) {
  const open = request?.status === "open";
  return (
    <section className="card flex flex-col gap-3" data-testid="publishing-notice" aria-labelledby="publishing-notice-title">
      <h2 id="publishing-notice-title" className="text-xl font-semibold text-fg">
        {kind === "event" ? o.eventNoticeTitle : o.pageNoticeTitle}
      </h2>
      <p className="text-fg-muted">{kind === "event" ? o.eventNoticeBody : o.pageNoticeBody}</p>
      {kind === "event" && <p className="text-sm text-fg-subtle">{o.inviteHint}</p>}
      {open && <p className="text-sm text-warning">{o.statusOpen}</p>}
      <div className="flex flex-wrap gap-2">
        <Link href="/me/organiser" prefetch={false} className="btn-primary">
          {open ? o.requestPendingCta : o.requestCta}
        </Link>
        {hasPages && (
          <Link href="/me/pages" prefetch={false} className="btn-secondary">
            {o.myPagesCta}
          </Link>
        )}
      </div>
    </section>
  );
}
