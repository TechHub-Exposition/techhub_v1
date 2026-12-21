"use client";
import { useActionState } from "react";
import { messages } from "@/lib/messages/en";
import { updateProfileAction, type ProfileFormState } from "./profile-actions";
import {
  CityField,
  describedBy,
  Field,
  FormError,
  HandleField,
  InstitutionField,
  InterestsField,
  RoleField,
  submitWithoutReset,
} from "./profile-fields";
import type { MyProfile, ProfileOptions } from "./my-profile";

const f = messages.profileForm;
const initial: ProfileFormState = { status: "idle", errors: {} };

/**
 * FR-PRO-4: /me editor. Inputs are uncontrolled with defaultValue; submitWithoutReset keeps what
 * the user typed when a save fails.
 */
export function ProfileEditor({ profile, options }: { profile: MyProfile; options: ProfileOptions }) {
  const { topics, cities, institutions } = options;
  const [state, action, pending] = useActionState(updateProfileAction, initial);
  const e = state.errors;

  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="flex flex-col gap-8" noValidate>
      <section className="card flex flex-col gap-5">
        <h2 className="eyebrow text-[0.8625rem]">{f.publicSection}</h2>
        <Field id="displayName" label={f.displayName} error={e.displayName}>
          <input
            id="displayName"
            name="displayName"
            className="input"
            defaultValue={profile.displayName}
            required
            maxLength={80}
            autoComplete="name"
            aria-invalid={e.displayName ? true : undefined}
            aria-describedby={describedBy("displayName", false, e.displayName)}
          />
        </Field>
        <HandleField value={profile.handle} error={e.handle} />
        <RoleField value={profile.role} error={e.role} />
        <Field id="bio" label={f.bio} help={f.bioHelp} error={e.bio}>
          <textarea
            id="bio"
            name="bio"
            className="input min-h-24"
            defaultValue={profile.bio ?? ""}
            maxLength={160}
            aria-invalid={e.bio ? true : undefined}
            aria-describedby={describedBy("bio", true, e.bio)}
          />
        </Field>
        <Field id="organisation" label={f.organisation} help={f.organisationHelp} error={e.organisation}>
          <input
            id="organisation"
            name="organisation"
            className="input"
            defaultValue={profile.organisation ?? ""}
            maxLength={80}
            autoComplete="organization"
            aria-invalid={e.organisation ? true : undefined}
            aria-describedby={describedBy("organisation", true, e.organisation)}
          />
        </Field>
        <fieldset className="flex flex-col gap-4">
          <legend className="mb-1 text-sm font-semibold text-fg">{f.links}</legend>
          <p className="text-xs text-fg-muted">{f.linksHelp}</p>
          {(["linkedin", "github", "website"] as const).map((k) => (
            <Field key={k} id={k} label={f[k]} error={e[k]}>
              <input
                id={k}
                name={k}
                type="url"
                inputMode="url"
                className="input"
                defaultValue={profile.links[k] ?? ""}
                placeholder={f[`${k}Placeholder`]}
                aria-invalid={e[k] ? true : undefined}
                aria-describedby={describedBy(k, false, e[k])}
              />
            </Field>
          ))}
        </fieldset>
      </section>

      <section className="card flex flex-col gap-5">
        <h2 className="eyebrow">{f.privateSection}</h2>
        <CityField value={profile.city} cities={cities} error={e.city} />
        <InterestsField value={profile.interests} topics={topics} error={e.interests} />
        <InstitutionField
          value={profile.institutionId}
          pending={profile.pendingInstitution}
          institutions={institutions}
          error={e.institution}
          requestError={e.institutionRequest}
        />
      </section>

      <section className="card flex flex-col gap-4">
        <h2 className="eyebrow">{f.privacySection}</h2>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="showInstitution"
            defaultChecked={profile.showInstitution}
            className="mt-1 size-4 accent-gold-400"
            aria-describedby="showInstitution-help"
          />
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-fg">{f.showInstitution}</span>
            <span id="showInstitution-help" className="text-xs text-fg-muted">
              {f.showInstitutionHelp}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="showGoing"
            defaultChecked={profile.showGoing}
            className="mt-1 size-4 accent-gold-400"
            aria-describedby="showGoing-help"
          />
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-fg">{f.showGoing}</span>
            <span id="showGoing-help" className="text-xs text-fg-muted">
              {f.showGoingHelp}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="showInterested"
            defaultChecked={profile.showInterested}
            className="mt-1 size-4 accent-gold-400"
            aria-describedby="showInterested-help"
          />
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-fg">{f.showInterested}</span>
            <span id="showInterested-help" className="text-xs text-fg-muted">
              {f.showInterestedHelp}
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            name="notifyReminders"
            defaultChecked={profile.notifyReminders}
            className="mt-1 size-4 accent-gold-400"
            aria-describedby="notifyReminders-help"
          />
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-fg">{f.notifyReminders}</span>
            <span id="notifyReminders-help" className="text-xs text-fg-muted">
              {f.notifyRemindersHelp}
            </span>
          </span>
        </label>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="btn-solid" disabled={pending}>
          {pending ? f.saving : f.save}
        </button>
        <p aria-live="polite" className="text-sm text-success" data-testid="profile-saved">
          {state.status === "saved" && !pending ? f.saved : ""}
        </p>
        <FormError error={e.form} />
      </div>
    </form>
  );
}
