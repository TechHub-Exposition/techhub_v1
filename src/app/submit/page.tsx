import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { EventSubmitForm, getSubmitFormLookups } from "@/modules/events";
import { getCurrentUser, getMyOrganiserRequest, getPublishingRights, PublishingNotice } from "@/modules/identity";
import { SubmitBackground } from "./submit-background";
import "./submit-background.css";

export const metadata: Metadata = { title: messages.submit.heading, robots: { index: false } };

// FR-SUB-1 (#26), FR-ORG-3. Dynamic: reads the session (SEC-14), so it is never cached (rule 7).
// Events are posted under a page the caller manages; only admins may post with no page. An account
// with neither sees a notice instead of the form. The insert trigger and RLS enforce the same rule.
export default async function SubmitPage({ searchParams }: PageProps<"/submit">) {
  const [user, sp] = await Promise.all([getCurrentUser(), searchParams]);
  const pageHandle = typeof sp.page === "string" ? sp.page.toLowerCase() : undefined;
  if (!user) {
    const target = pageHandle ? `/submit?page=${encodeURIComponent(pageHandle)}` : "/submit";
    redirect(`/login?next=${encodeURIComponent(target)}`);
  }

  const [lookups, rights] = await Promise.all([getSubmitFormLookups(), getPublishingRights()]);
  const canSubmit = rights.isAdmin || lookups.myPages.length > 0;
  const initialPageId = lookups.myPages.find((p) => p.handle === pageHandle)?.id;
  const request = canSubmit || rights.isOrganiser || lookups.pageReview ? null : await getMyOrganiserRequest();

  return (
    <>
    <SubmitBackground />
    <div className="submit-page flex flex-col gap-6">
      <div className="submit-content submit-heading">
        <h1 className="text-3xl font-bold text-fg">{messages.submit.heading}</h1>
        <p className="text-fg-muted">{messages.submit.intro}</p>
      </div>
      <div className="submit-content">
        {canSubmit ? (
          <EventSubmitForm lookups={lookups} userId={user.id} allowJustMe={rights.isAdmin} initialPageId={initialPageId} />
        ) : (
          <PublishingNotice kind="event" request={request} canCreate={rights.isOrganiser} pageReview={lookups.pageReview} />
        )}
      </div>
    </div>
    </>
  );
}
