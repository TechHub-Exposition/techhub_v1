"use client";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { startTransition, useCallback, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { publicEnv } from "@/lib/env";
import { messages } from "@/lib/messages/en";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { createPageAction } from "./actions";
import { LogoImageError, processLogoImage, type LogoImageErrorReason } from "./logo-image";
import { PAGE_TYPES, type PageType } from "./schemas";

const f = messages.pageCreate;

type TurnstileApi = {
  render: (el: Element, opts: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

function turnstileApi(): TurnstileApi | undefined {
  return (window as unknown as { turnstile?: TurnstileApi }).turnstile;
}

function Field({ id, label, help, children }: { id: string; label: string; help?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-fg">
        {label}
      </label>
      {children}
      {help && <p className="text-xs text-fg-muted">{help}</p>}
    </div>
  );
}

const TYPE_LABEL: Record<PageType, string> = {
  university_club: f.typeUniversityClub,
  company: f.typeCompany,
  community: f.typeCommunity,
  event_series: f.typeEventSeries,
};

const LINK_FIELDS = ["website", "linkedin", "facebook", "instagram", "x", "youtube", "github"] as const;
const LINK_LABEL: Record<(typeof LINK_FIELDS)[number], string> = {
  website: f.website,
  linkedin: f.linkedin,
  facebook: f.facebook,
  instagram: f.instagram,
  x: f.x,
  youtube: f.youtube,
  github: f.github,
};

type FormState = {
  name: string;
  handle: string;
  type: PageType;
  description: string;
  logo_path: string;
  links: Partial<Record<(typeof LINK_FIELDS)[number], string>>;
  contact_email: string;
  city: string;
  admins: string;
};

/** "@ann, bob carl" -> ["ann", "bob", "carl"]; the schema validates each handle. */
function parseAdmins(raw: string): string[] {
  return [...new Set(raw.split(/[\s,]+/).map((h) => h.trim().replace(/^@/, "").toLowerCase()).filter(Boolean))];
}

const initialState = (): FormState => ({
  name: "",
  handle: "",
  type: "community",
  description: "",
  logo_path: "",
  links: {},
  contact_email: "",
  city: "",
  admins: "",
});

export function PageCreateForm({ userId }: { userId: string }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(initialState);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [result, setResult] = useState<{ handle: string; pending: boolean; failedAdmins: string[] } | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileLoaded, setTurnstileLoaded] = useState(false);
  const widgetId = useRef<string | null>(null);
  const siteKey = publicEnv().NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function logoErrorMessage(reason: LogoImageErrorReason): string {
    switch (reason) {
      case "wrong_type":
        return f.logoWrongType;
      case "too_large_input":
        return f.logoTooLarge;
      default:
        return f.logoProcessFailed;
    }
  }

  async function handleLogoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLogoError(null);
    setLogoUploading(true);
    try {
      const processed = await processLogoImage(file);
      const path = `${userId}/${crypto.randomUUID()}.webp`;
      const { error: uploadError } = await createBrowserSupabase()
        .storage.from("page-logos")
        .upload(path, processed, { contentType: "image/webp" });
      if (uploadError) {
        setLogoError(f.logoUploadFailed);
        return;
      }
      set("logo_path", `page-logos/${path}`);
    } catch (err) {
      setLogoError(err instanceof LogoImageError ? logoErrorMessage(err.reason) : f.logoUploadFailed);
    } finally {
      setLogoUploading(false);
    }
  }

  function removeLogo() {
    set("logo_path", "");
  }

  const turnstileContainer = useCallback(
    (el: HTMLDivElement | null) => {
      const api = turnstileApi();
      if (!el || !api || !siteKey || !turnstileLoaded) return;
      widgetId.current = api.render(el, {
        sitekey: siteKey,
        callback: (token: string) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => setTurnstileToken(""),
      });
      return () => {
        if (widgetId.current) api.remove(widgetId.current);
        widgetId.current = null;
        setTurnstileToken("");
      };
    },
    [siteKey, turnstileLoaded],
  );

  function resetTurnstile() {
    setTurnstileToken("");
    if (widgetId.current) turnstileApi()?.reset(widgetId.current);
  }

  function save() {
    setPending(true);
    setError(null);
    setFieldError(null);
    startTransition(async () => {
      const res = await createPageAction({
        turnstileToken,
        name: form.name,
        handle: form.handle,
        type: form.type,
        description: form.description,
        logo_path: form.logo_path,
        links: form.links,
        contact_email: form.contact_email,
        city: form.city,
        admins: parseAdmins(form.admins),
      });
      setPending(false);
      resetTurnstile();
      if (!res.ok) {
        setError(res.error);
        if (res.field) setFieldError(res.field);
        return;
      }
      setResult({ handle: res.handle, pending: res.status === "pending", failedAdmins: res.failedAdmins });
      router.refresh();
    });
  }

  if (result) {
    return (
      <div className="card flex flex-col gap-3">
        <p className="text-success">{result.pending ? f.submittedPending : f.submittedPending}</p>
        {result.failedAdmins.length > 0 ? (
          <p className="text-sm text-warning" role="status">
            {f.adminsFailed}
            {result.failedAdmins.map((h) => `@${h}`).join(", ")}. {f.adminsFailedHint}
          </p>
        ) : null}
        <button type="button" className="btn-secondary self-start" onClick={() => setResult(null)}>
          {f.viewPage}
        </button>
      </div>
    );
  }

  return (
    <form
      className="card flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div>
        <h2 className="text-xl font-bold text-fg">{f.heading}</h2>
        <p className="text-sm text-fg-muted">{f.intro}</p>
      </div>

      <Field id="page-name" label={f.name}>
        <input
          id="page-name"
          className="input"
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          maxLength={80}
          required
        />
      </Field>

      <Field id="page-handle" label={f.handle} help={f.handleHelp}>
        <input
          id="page-handle"
          className="input"
          value={form.handle}
          onChange={(e) => set("handle", e.target.value.toLowerCase())}
          maxLength={30}
          required
        />
      </Field>

      <Field id="page-type" label={f.type}>
        <select id="page-type" className="input" value={form.type} onChange={(e) => set("type", e.target.value as PageType)}>
          {PAGE_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </Field>

      <Field id="page-description" label={f.description} help={f.descriptionHelp}>
        <textarea
          id="page-description"
          className="input"
          rows={3}
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          maxLength={300}
          required
        />
      </Field>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-semibold text-fg">{f.logo}</label>
        {form.logo_path ? (
          <div className="flex items-center gap-3">
            <span className="text-sm text-success">{f.logoUploaded}</span>
            <button type="button" className="nav-link !px-0" onClick={removeLogo}>
              {f.logoRemove}
            </button>
          </div>
        ) : (
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleLogoChange} disabled={logoUploading} />
        )}
        {logoUploading && <p className="text-xs text-fg-muted">{f.logoUploading}</p>}
        {logoError && <p className="text-sm text-danger">{logoError}</p>}
        <p className="text-xs text-fg-muted">{f.logoHelp}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {LINK_FIELDS.map((key) => (
          <Field key={key} id={`page-link-${key}`} label={LINK_LABEL[key]}>
            <input
              id={`page-link-${key}`}
              className="input"
              value={form.links[key] ?? ""}
              onChange={(e) => set("links", { ...form.links, [key]: e.target.value })}
              placeholder="https://"
            />
          </Field>
        ))}
      </div>

      <Field id="page-contact-email" label={f.contactEmail} help={f.contactEmailHelp}>
        <input
          id="page-contact-email"
          type="email"
          className="input"
          value={form.contact_email}
          onChange={(e) => set("contact_email", e.target.value)}
        />
      </Field>

      <Field id="page-city" label={f.city} help={f.cityHelp}>
        <input id="page-city" className="input" value={form.city} onChange={(e) => set("city", e.target.value)} />
      </Field>

      <Field id="page-admins" label={f.admins} help={f.adminsHelp}>
        <input
          id="page-admins"
          className="input"
          value={form.admins}
          onChange={(e) => set("admins", e.target.value)}
          placeholder="@handle, @handle"
          autoComplete="off"
        />
      </Field>

      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" onReady={() => setTurnstileLoaded(true)} />
      {siteKey ? <div ref={turnstileContainer} /> : <p className="text-sm text-danger">{f.turnstileMissing}</p>}

      {fieldError && <p className="text-sm text-danger">{fieldError}</p>}
      {error && <p className="text-sm text-danger">{error}</p>}

      <button type="submit" className="btn-primary self-start" disabled={pending || !turnstileToken || !form.logo_path}>
        {pending ? f.submitting : f.submit}
      </button>
    </form>
  );
}
