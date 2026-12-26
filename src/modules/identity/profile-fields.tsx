import { startTransition, type FormEvent, type ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import { OTHER_INSTITUTION, PROFILE_ROLES, type ProfileRole } from "./profile-schema";
import type { InstitutionOption, Option } from "./my-profile";

const f = messages.profileForm;

/** Shared inputs for /me and onboarding. Each optional field states its purpose (NFR-PRIV-5). */

export function Field({
  id,
  label,
  help,
  error,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-fg">
        {label}
      </label>
      {children}
      {help && (
        <p id={`${id}-help`} className="text-xs text-fg-muted">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** aria-describedby for an input with optional help and error text. */
export function describedBy(id: string, help: boolean, error?: string) {
  return [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
}

export function HandleField({ value, error }: { value: string; error?: string }) {
  return (
    <Field id="handle" label={f.handle} help={f.handleHelp} error={error}>
      <div className="flex items-center gap-2">
        <span className="text-fg-muted" aria-hidden>
          @
        </span>
        <input
          id="handle"
          name="handle"
          className="input"
          defaultValue={value}
          required
          minLength={3}
          maxLength={30}
          pattern="[A-Za-z0-9_]{3,30}"
          autoCapitalize="none"
          autoComplete="username"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy("handle", true, error)}
        />
      </div>
    </Field>
  );
}

export function RoleField({ value, error }: { value: ProfileRole | null; error?: string }) {
  return (
    <Field id="role" label={f.role} help={f.roleHelp} error={error}>
      <select
        id="role"
        name="role"
        className="input"
        defaultValue={value ?? ""}
        aria-describedby={describedBy("role", true, error)}
      >
        <option value="">{f.roleNone}</option>
        {PROFILE_ROLES.map((r) => (
          <option key={r} value={r}>
            {messages.profile.roleLabel[r]}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function CityField({ value, cities, error }: { value: string | null; cities: Option[]; error?: string }) {
  return (
    <Field id="city" label={f.city} help={f.cityHelp} error={error}>
      <select
        id="city"
        name="city"
        className="input"
        defaultValue={value ?? ""}
        aria-describedby={describedBy("city", true, error)}
      >
        <option value="">{f.cityNone}</option>
        {cities.map((c) => (
          <option key={c.slug} value={c.slug}>
            {c.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

/**
 * FR-INST-3, FR-INST-4: pick an institution from the list, or "Other, request it" and type a name.
 * The name box is shown by CSS (:has on the selected option), so it works without JavaScript.
 */
export function InstitutionField({
  value,
  pending,
  institutions,
  error,
  requestError,
}: {
  value: string | null;
  pending: string | null;
  institutions: InstitutionOption[];
  error?: string;
  requestError?: string;
}) {
  return (
    <div className="group flex flex-col gap-3">
      <Field id="institution" label={f.institution} help={f.institutionHelp} error={error}>
        <select
          id="institution"
          name="institution"
          className="input"
          defaultValue={value ?? ""}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy("institution", true, error)}
        >
          <option value="">{f.institutionNone}</option>
          {institutions.map((i) => (
            <option key={i.id} value={i.id}>
              {i.name}
            </option>
          ))}
          <option value={OTHER_INSTITUTION} className="inst-other">
            {f.institutionOther}
          </option>
        </select>
      </Field>
      {pending && (
        <p className="text-xs text-fg-muted" data-testid="institution-pending">
          {f.institutionPending} {pending}
        </p>
      )}
      <div className={`flex-col gap-1.5 ${requestError ? "flex" : "hidden"} group-has-[.inst-other:checked]:flex`}>
        <Field
          id="institutionRequest"
          label={f.institutionRequest}
          help={f.institutionRequestHelp}
          error={requestError}
        >
          <input
            id="institutionRequest"
            name="institutionRequest"
            className="input"
            maxLength={120}
            autoComplete="organization"
            aria-invalid={requestError ? true : undefined}
            aria-describedby={describedBy("institutionRequest", true, requestError)}
          />
        </Field>
      </div>
    </div>
  );
}

/** Topic chips: native checkboxes, so they work without JavaScript and from the keyboard. */
export function InterestsField({ value, topics, error }: { value: string[]; topics: Option[]; error?: string }) {
  const selected = new Set(value);
  return (
    <fieldset id="interests" className="flex scroll-mt-24 flex-col gap-1.5" aria-describedby={describedBy("interests", true, error)}>
      <legend className="mb-1.5 text-sm font-semibold text-fg">{f.interests}</legend>
      <div className="flex flex-wrap gap-2">
        {topics.map((t) => (
          <label key={t.slug} className="chip cursor-pointer has-[:checked]:border-line-gold has-[:checked]:bg-gold-400/10 has-[:checked]:text-gold-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold-400">
            <input
              type="checkbox"
              name="interests"
              value={t.slug}
              defaultChecked={selected.has(t.slug)}
              className="sr-only"
            />
            {t.name}
          </label>
        ))}
      </div>
      <p id="interests-help" className="text-xs text-fg-muted">
        {f.interestsHelp}
      </p>
      {error && (
        <p id="interests-error" role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function FormError({ error }: { error?: string }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-danger">
      {error}
    </p>
  );
}

/**
 * React 19 resets uncontrolled inputs after a form action, which would wipe what the user typed
 * when the server returns a validation error. With JavaScript we submit through the same action
 * without the reset; without JavaScript the form still posts normally.
 */
export function submitWithoutReset(dispatch: (form: FormData) => void) {
  return (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const submitter = (ev.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const form = new FormData(ev.currentTarget, submitter);
    startTransition(() => dispatch(form));
  };
}
