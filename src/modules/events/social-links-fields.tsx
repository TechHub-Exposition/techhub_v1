"use client";

import { messages } from "@/lib/messages/en";
import { EVENT_SOCIAL_KEYS, type EventSocialKey } from "./field-rules";

export type SocialLinksFormValue = Partial<Record<EventSocialKey, string>>;

/** Optional social media links for the submit and edit forms (events.social_links). */
export function SocialLinksFields({
  value,
  onChange,
}: {
  value: SocialLinksFormValue;
  onChange: (value: SocialLinksFormValue) => void;
}) {
  const s = messages.eventSocial;
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-semibold text-fg">{s.heading}</legend>
      <p className="text-xs text-fg-muted">{s.help}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {EVENT_SOCIAL_KEYS.map((key) => (
          <div key={key} className="flex flex-col gap-1.5">
            <label htmlFor={`social-${key}`} className="text-xs font-medium text-fg-soft">
              {s.networks[key]}
            </label>
            <input
              id={`social-${key}`}
              type="url"
              pattern="https://.+"
              maxLength={300}
              placeholder="https://"
              className="input"
              value={value[key] ?? ""}
              onChange={(e) => onChange({ ...value, [key]: e.target.value })}
            />
          </div>
        ))}
      </div>
    </fieldset>
  );
}
