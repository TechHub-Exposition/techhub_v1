"use client";
import { useActionState } from "react";
import { messages } from "@/lib/messages/en";
import { completeOnboardingAction, type ProfileFormState } from "./profile-actions";
import {
  CityField,
  FormError,
  HandleField,
  InstitutionField,
  InterestsField,
  RoleField,
  submitWithoutReset,
} from "./profile-fields";
import type { MyProfile, ProfileOptions } from "./my-profile";

const o = messages.onboarding;
const initial: ProfileFormState = { status: "idle", errors: {} };

/**
 * FR-PRO-3: one skippable screen after first login. Only the age confirmation is required, for
 * both buttons (NFR-PRIV-6). On success the action redirects to `next`, where any pending action
 * (FR-AUTH-4) is picked up from sessionStorage.
 */
export function OnboardingForm({
  profile,
  options,
  next,
}: {
  profile: MyProfile;
  options: ProfileOptions;
  next: string;
}) {
  const { topics, cities, institutions } = options;
  const [state, action, pending] = useActionState(completeOnboardingAction, initial);
  const e = state.errors;

  return (
    <form action={action} onSubmit={submitWithoutReset(action)} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="next" value={next} />
      <HandleField value={profile.handle} error={e.handle} />
      <RoleField value={profile.role} error={e.role} />
      <InterestsField value={profile.interests} topics={topics} error={e.interests} />
      <CityField value={profile.city} cities={cities} error={e.city} />
      <InstitutionField
        value={profile.institutionId}
        pending={profile.pendingInstitution}
        institutions={institutions}
        error={e.institution}
        requestError={e.institutionRequest}
      />

      <div className="flex flex-col gap-1.5 rounded-lg border border-line-gold p-4">
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            name="ageConfirmed"
            required
            className="size-4 accent-gold-400"
            aria-describedby="ageConfirmed-help"
            aria-invalid={e.ageConfirmed ? true : undefined}
          />
          <span className="text-sm font-semibold text-fg">{o.ageConfirm}</span>
        </label>
        <p id="ageConfirmed-help" className="text-xs text-fg-muted">
          {o.ageHelp}
        </p>
        <FormError error={e.ageConfirmed} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" name="intent" value="continue" className="btn-solid" disabled={pending}>
          {o.continue}
        </button>
        <button type="submit" name="intent" value="skip" className="btn-secondary" disabled={pending}>
          {o.skip}
        </button>
      </div>
      <p className="text-xs text-fg-muted">{o.skipHelp}</p>
      <FormError error={e.form} />
    </form>
  );
}
