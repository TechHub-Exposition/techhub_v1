"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState, type FormEvent } from "react";
import { messages } from "@/lib/messages/en";
import { requestOrganiserAction } from "./organiser-actions";

const o = messages.organiser;

/** FR-ORG-1: request an organiser account. An admin approves it in Admin → Organisers. */
export function OrganiserRequestForm() {
  const router = useRouter();
  const [orgName, setOrgName] = useState("");
  const [orgRole, setOrgRole] = useState("");
  const [link, setLink] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    startTransition(async () => {
      const r = await requestOrganiserAction({ orgName, orgRole, link });
      setPending(false);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-4" aria-describedby={error ? "organiser-error" : undefined}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="org_name" className="text-sm font-semibold text-fg">{o.orgName}</label>
        <input id="org_name" className="input" required maxLength={120} value={orgName} onChange={(e) => setOrgName(e.target.value)} />
        <p className="text-xs text-fg-muted">{o.orgNameHelp}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="org_role" className="text-sm font-semibold text-fg">{o.orgRole}</label>
        <input id="org_role" className="input" required maxLength={80} value={orgRole} onChange={(e) => setOrgRole(e.target.value)} />
        <p className="text-xs text-fg-muted">{o.orgRoleHelp}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="org_link" className="text-sm font-semibold text-fg">{o.link}</label>
        <input id="org_link" type="url" className="input" maxLength={300} value={link} onChange={(e) => setLink(e.target.value)} />
        <p className="text-xs text-fg-muted">{o.linkHelp}</p>
      </div>
      {error && <p id="organiser-error" role="alert" className="text-sm text-danger">{error}</p>}
      <div>
        <button type="submit" className="btn-primary" disabled={pending}>
          {pending ? o.submitting : o.submit}
        </button>
      </div>
    </form>
  );
}
