"use client";

import type { ComponentProps } from "react";
import { messages } from "@/lib/messages/en";
import { EVENT_SOCIAL_KEYS, withHttps, type EventLinks } from "./field-rules";
import { SocialIcon } from "./event-social-links";

const m = messages.eventLinks;

/** An https:// link input. Typing "hackx.lk" and leaving the field turns it into "https://hackx.lk". */
export function UrlInput({
  id,
  value,
  onChange,
  maxLength = 500,
  ...rest
}: { id: string; value: string; onChange: (value: string) => void } & Omit<ComponentProps<"input">, "onChange" | "value">) {
  return (
    <input
      {...rest}
      id={id}
      type="url"
      inputMode="url"
      pattern="https://.+"
      title={m.httpsOnly}
      placeholder="https://"
      maxLength={maxLength}
      className="input"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        const fixed = withHttps(e.target.value);
        if (fixed !== value) onChange(fixed);
      }}
    />
  );
}

/** The event's own website: the main link on its post and page (FR-SUB-15). */
export function EventWebsiteField({ value, onChange }: { value: EventLinks; onChange: (value: EventLinks) => void }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor="event_website" className="text-sm font-semibold text-fg">{m.website}</label>
      <UrlInput
        id="event_website"
        maxLength={300}
        aria-describedby="event_website-help"
        value={value.website ?? ""}
        onChange={(website) => onChange({ ...value, website })}
      />
      <p id="event_website-help" className="text-xs text-fg-muted">{m.websiteHelp}</p>
    </div>
  );
}

/** The registration link, with a shortcut for events that take registrations on their own website. */
export function RegistrationUrlField({ value, onChange, website }: { value: string; onChange: (value: string) => void; website?: string }) {
  const site = withHttps(website ?? "");
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor="registration_url" className="text-sm font-semibold text-fg">{m.registrationUrl}</label>
      <UrlInput id="registration_url" required value={value} onChange={onChange} />
      {site && !value && (
        <button type="button" className="nav-link self-start" onClick={() => onChange(site)}>{m.useWebsite}</button>
      )}
    </div>
  );
}

/** Optional social media links for the submit and edit forms (events.social_links). */
export function SocialLinksFields({ value, onChange }: { value: EventLinks; onChange: (value: EventLinks) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {EVENT_SOCIAL_KEYS.map((key) => (
        <div key={key} className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={`social-${key}`} className="flex items-center gap-2 text-sm font-medium text-fg-soft">
            <SocialIcon network={key} className="size-4 text-fg-muted" />
            {messages.eventSocial.networks[key]}
          </label>
          <UrlInput id={`social-${key}`} maxLength={300} value={value[key] ?? ""} onChange={(url) => onChange({ ...value, [key]: url })} />
        </div>
      ))}
    </div>
  );
}
