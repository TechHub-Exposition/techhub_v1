import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { messages } from "@/lib/messages/en";
import { EventSubmitForm, getSubmitFormLookups } from "@/modules/events";
import { getCurrentUser } from "@/modules/identity";
import { SubmitBackground } from "./submit-background";
import "./submit-background.css";

export const metadata: Metadata = { title: messages.submit.heading, robots: { index: false } };

// FR-SUB-1 (#26). Dynamic: reads the session (SEC-14), so it is never cached (rule 7).
export default async function SubmitPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/submit");

  const lookups = await getSubmitFormLookups();

  return (
    <>
    <SubmitBackground />
    <div className="submit-page flex flex-col gap-6">
      <div className="submit-content submit-heading">
        <h1 className="text-3xl font-bold text-fg">{messages.submit.heading}</h1>
        <p className="text-fg-muted">{messages.submit.intro}</p>
      </div>
      <div className="submit-content"><EventSubmitForm lookups={lookups} userId={user.id} /></div>
    </div>
    </>
  );
}
