import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { getCurrentUser, getMyOrganiserRequest, getPublishingRights, OrganiserRequestForm } from "@/modules/identity";
import { AccountNav } from "../account-nav";

const o = messages.organiser;

export const metadata: Metadata = { title: o.heading, robots: { index: false } };

// FR-ORG-1: request an organiser account and see the request's status. Dynamic: reads the session.
export default async function OrganiserRequestPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/me/organiser");
  const [rights, request] = await Promise.all([getPublishingRights(), getMyOrganiserRequest()]);
  const canCreate = rights.isAdmin || rights.isOrganiser;

  return (
    <div className="flex flex-col gap-6">
      <AccountNav />
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-fg">{o.heading}</h1>
        <p className="text-fg-muted">{o.intro}</p>
      </div>

      {canCreate ? (
        <div className="card flex flex-col gap-3">
          <p className="text-success">{o.statusApproved}</p>
          <div>
            <Link href="/me/pages" prefetch={false} className="btn-primary">{o.createPageCta}</Link>
          </div>
        </div>
      ) : request?.status === "open" ? (
        <div className="card flex flex-col gap-1">
          <p className="font-semibold text-fg">{request.orgName}</p>
          <p className="text-warning">{o.statusOpen}</p>
        </div>
      ) : (
        <>
          {request?.status === "declined" && (
            <div className="card flex flex-col gap-1">
              <p className="text-danger">{o.statusDeclined}</p>
              {request.declineReason && (
                <p className="text-sm text-fg-muted">
                  {o.declineReason}: {request.declineReason}
                </p>
              )}
            </div>
          )}
          <OrganiserRequestForm />
          <p className="text-sm text-fg-subtle">{o.inviteHint}</p>
        </>
      )}
    </div>
  );
}
