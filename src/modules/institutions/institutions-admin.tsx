"use client";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";
import { messages } from "@/lib/messages/en";
import {
  addInstitutionAction,
  mergeInstitutionAction,
  resolveInstitutionRequestAction,
  updateInstitutionAction,
  type Institution,
  type InstitutionFormState,
  type InstitutionRequest,
} from "./actions";
import type { InstitutionKind } from "./schema";

const m = messages.admin;
const im = messages.institutions;
const idleState: InstitutionFormState = { status: "idle", errors: {} };
const KINDS: { value: InstitutionKind; label: string }[] = [
  { value: "university", label: im.kindUniversity },
  { value: "institute", label: im.kindInstitute },
  { value: "other", label: im.kindOther },
];

function useAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<{ ok: boolean; error?: string }>, onOk?: () => void) {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const result = await action();
      setPending(false);
      if (!result.ok) setError(result.error ?? messages.errors.generic);
      else {
        onOk?.();
        router.refresh();
      }
    });
  }
  return { pending, error, run };
}

/** Same completion semantics as useAction(), but for the FormData-based institution actions. */
function useInstitutionForm(action: (prev: InstitutionFormState, form: FormData) => Promise<InstitutionFormState>) {
  const router = useRouter();
  const [state, setState] = useState(idleState);
  const [pending, setPending] = useState(false);
  function submit(form: FormData, onSaved?: () => void) {
    setPending(true);
    startTransition(async () => {
      const result = await action(idleState, form);
      setPending(false);
      setState(result);
      if (result.status === "saved") {
        router.refresh();
        onSaved?.();
      }
    });
  }
  return { state, pending, submit };
}

function RequestRow({ request, institutions }: { request: InstitutionRequest; institutions: Institution[] }) {
  const { pending, error, run } = useAction();
  const [institutionId, setInstitutionId] = useState("");

  return (
    <li className="flex flex-col gap-2 border-b border-line/50 pb-3 text-sm last:border-0" data-testid={`request-row-${request.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-fg">{request.name}</span>
        <span className="text-fg-muted">
          {m.requestedBy} {request.requesterHandle ?? request.requesterDisplayName ?? "?"}
        </span>
      </div>
      {error && <p className="text-danger">{error}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="input"
          value={institutionId}
          onChange={(ev) => setInstitutionId(ev.target.value)}
          disabled={pending}
        >
          <option value="">{m.noInstitution}</option>
          {institutions.map((inst) => (
            <option key={inst.id} value={inst.id}>
              {inst.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn-secondary"
          disabled={pending}
          onClick={() =>
            run(() =>
              resolveInstitutionRequestAction({
                requestId: request.id,
                action: "accept",
                institutionId: institutionId || undefined,
              }),
            )
          }
        >
          {m.acceptAction}
        </button>
        <button
          type="button"
          className="btn-danger"
          disabled={pending}
          onClick={() => run(() => resolveInstitutionRequestAction({ requestId: request.id, action: "decline" }))}
        >
          {m.declineAction}
        </button>
      </div>
    </li>
  );
}

function RequestsSection({ requests, institutions }: { requests: InstitutionRequest[]; institutions: Institution[] }) {
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-fg">{m.institutionRequestsHeading}</h2>
      {requests.length === 0 ? (
        <p className="text-sm text-fg-muted">{m.emptyInstitutionRequests}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {requests.map((request) => (
            <RequestRow key={request.id} request={request} institutions={institutions} />
          ))}
        </ul>
      )}
    </section>
  );
}

function InstitutionFields({ state }: { state: InstitutionFormState }) {
  return (
    <>
      <input className="input" name="slug" placeholder={m.slug} required />
      <input className="input" name="name" placeholder={m.name} required />
      <input className="input" name="shortName" placeholder={m.shortName} />
      <select className="input" name="kind" defaultValue="other" required>
        {KINDS.map((k) => (
          <option key={k.value} value={k.value}>
            {k.label}
          </option>
        ))}
      </select>
      <input className="input" name="city" placeholder={m.city} />
      <input className="input" name="website" placeholder={m.website} />
      {state.status === "error" && state.errors.form && <p className="text-sm text-danger">{state.errors.form}</p>}
    </>
  );
}

function InstitutionRow({ institution }: { institution: Institution }) {
  const { state, pending, submit } = useInstitutionForm(updateInstitutionAction);
  const [editing, setEditing] = useState(false);

  if (!editing) {
    return (
      <li className="flex flex-wrap items-center gap-2 text-sm" data-testid={`institution-row-${institution.slug}`}>
        <span className="w-48 font-medium text-fg">{institution.name}</span>
        <span className="text-fg-muted">/{institution.slug}</span>
        <span className="text-fg-muted">{institution.kind}</span>
        <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
          {m.edit}
        </button>
      </li>
    );
  }

  return (
    <li className="border-b border-line/50 pb-3 last:border-0" data-testid={`institution-row-${institution.slug}`}>
      <form
        className="flex flex-wrap items-end gap-2 text-sm"
        onSubmit={(ev) => {
          ev.preventDefault();
          submit(new FormData(ev.currentTarget), () => setEditing(false));
        }}
      >
        <input type="hidden" name="id" value={institution.id} />
        <input className="input" name="slug" defaultValue={institution.slug} required />
        <input className="input" name="name" defaultValue={institution.name} required />
        <input className="input" name="shortName" defaultValue={institution.shortName ?? ""} placeholder={m.shortName} />
        <select className="input" name="kind" defaultValue={institution.kind}>
          {KINDS.map((k) => (
            <option key={k.value} value={k.value}>
              {k.label}
            </option>
          ))}
        </select>
        <input className="input" name="city" defaultValue={institution.city ?? ""} placeholder={m.city} />
        <input className="input" name="website" defaultValue={institution.website ?? ""} placeholder={m.website} />
        <button type="submit" className="btn-primary" disabled={pending}>
          {m.save}
        </button>
        <button type="button" className="btn-secondary" onClick={() => setEditing(false)}>
          {m.cancel}
        </button>
        {state.status === "error" && state.errors.form && <p className="w-full text-danger">{state.errors.form}</p>}
      </form>
    </li>
  );
}

function AddInstitutionForm() {
  const { state, pending, submit } = useInstitutionForm(addInstitutionAction);
  const [formKey, setFormKey] = useState(0);

  return (
    <form
      key={formKey}
      className="flex flex-wrap items-end gap-2 border-t border-line pt-3 text-sm"
      onSubmit={(ev) => {
        ev.preventDefault();
        submit(new FormData(ev.currentTarget), () => setFormKey((k) => k + 1));
      }}
    >
      <InstitutionFields state={state} />
      <button type="submit" className="btn-primary" disabled={pending}>
        {m.add}
      </button>
    </form>
  );
}

function MergeSection({ institutions }: { institutions: Institution[] }) {
  const { pending, error, run } = useAction();
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");

  return (
    <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3 text-sm">
      {error && <p className="w-full text-danger">{error}</p>}
      <select
        className="input"
        aria-label={m.selectInstitution}
        value={fromId}
        onChange={(ev) => setFromId(ev.target.value)}
        disabled={pending}
      >
        <option value="">{m.selectInstitution}</option>
        {institutions.map((inst) => (
          <option key={inst.id} value={inst.id}>
            {inst.name}
          </option>
        ))}
      </select>
      <select
        className="input"
        aria-label={m.mergeInto}
        value={toId}
        onChange={(ev) => setToId(ev.target.value)}
        disabled={pending}
      >
        <option value="">{m.mergeInto}</option>
        {institutions.map((inst) => (
          <option key={inst.id} value={inst.id}>
            {inst.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="btn-danger"
        disabled={pending || !fromId || !toId}
        onClick={() =>
          run(() => mergeInstitutionAction({ fromId, toId }), () => {
            setFromId("");
            setToId("");
          })
        }
      >
        {m.merge}
      </button>
    </div>
  );
}

/** FR-ADM-10: open institution requests (accept/decline), and the curated institutions list. */
export function InstitutionsAdmin({
  institutions,
  requests,
}: {
  institutions: Institution[];
  requests: InstitutionRequest[];
}) {
  return (
    <div className="flex flex-col gap-4">
      <RequestsSection requests={requests} institutions={institutions} />
      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-fg">{m.institutionsHeading}</h2>
        <ul className="flex flex-col gap-2">
          {institutions.map((institution) => (
            <InstitutionRow key={institution.id} institution={institution} />
          ))}
        </ul>
        <AddInstitutionForm />
        <MergeSection institutions={institutions} />
      </section>
    </div>
  );
}
