"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition, useState, type ChangeEvent, type ReactNode } from "react";
import { messages } from "@/lib/messages/en";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { updatePageAction } from "./actions";
import { LogoImageError, processBannerImage, processLogoImage, type LogoImageErrorReason } from "./logo-image";
import type { PageDetail, PageProposal } from "./queries";
import { PAGE_LINK_KEYS, PAGE_TYPES, type PageType } from "./schemas";

const c = messages.pageCreate;
const f = messages.pageEdit;

type LinkKey = (typeof PAGE_LINK_KEYS)[number];

const TYPE_LABEL: Record<PageType, string> = {
  university_club: c.typeUniversityClub,
  company: c.typeCompany,
  community: c.typeCommunity,
  event_series: c.typeEventSeries,
};

const LINK_LABEL: Record<LinkKey, string> = {
  website: c.website,
  linkedin: c.linkedin,
  facebook: c.facebook,
  instagram: c.instagram,
  x: c.x,
  youtube: c.youtube,
  github: c.github,
};

type FormState = {
  name: string;
  handle: string;
  type: PageType;
  description: string;
  logo_path: string;
  banner_path: string;
  links: Partial<Record<LinkKey, string>>;
  contact_email: string;
  city: string;
};

/** FR-PAGE-3: fields an owner's change to an approved page holds for admin review (pages_before_update). */
const REVIEW_FIELDS = ["name", "handle", "type", "logo_path", "contact_email"] as const;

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

function imageErrorMessage(reason: LogoImageErrorReason): string {
  switch (reason) {
    case "wrong_type":
      return c.logoWrongType;
    case "too_large_input":
      return c.logoTooLarge;
    default:
      return c.logoProcessFailed;
  }
}

function linksOf(page: PageDetail): Partial<Record<LinkKey, string>> {
  return Object.fromEntries(PAGE_LINK_KEYS.map((key) => [key, page.links?.[key] ?? ""]));
}

function sameLinks(a: Partial<Record<LinkKey, string>>, b: Partial<Record<LinkKey, string>>): boolean {
  return PAGE_LINK_KEYS.every((key) => (a[key] ?? "").trim() === (b[key] ?? "").trim());
}

/**
 * FR-PAGE-3, FR-PAGE-4: the owner's page edit form. Images are cropped and re-encoded in the
 * browser, uploaded to the page-logos bucket under the editor's own folder (storage RLS), then
 * saved by path; the replaced object is swept by the orphan cleanup (NFR-COST-3).
 */
export function PageEditForm({
  page,
  userId,
  isAdmin,
  storageUrl,
  cities,
  proposal,
}: {
  page: PageDetail;
  /** The owner's edit still waiting for review; the form starts from it so saving keeps it. */
  proposal: PageProposal;
  userId: string;
  /** Techhub admins' edits never trigger re-review, so the warning is hidden for them. */
  isAdmin: boolean;
  storageUrl: string;
  cities: { slug: string; name: string }[];
}) {
  const router = useRouter();
  const live: FormState = {
    name: page.name,
    handle: page.handle,
    type: page.type,
    description: page.description,
    logo_path: page.logo_path ?? "",
    banner_path: page.banner_path ?? "",
    links: linksOf(page),
    contact_email: page.contact_email ?? "",
    city: page.city ?? "",
  };
  // Admins edit the live page directly; an owner's proposal is reviewed on Admin > Pages.
  const p = isAdmin ? {} : (proposal.proposed ?? {});
  const str = (key: string, fallback: string) => (key in p ? String(p[key] ?? "") : fallback);
  const [form, setForm] = useState<FormState>(() => ({
    ...live,
    name: str("name", live.name),
    handle: str("handle", live.handle),
    type: str("type", live.type) as PageType,
    logo_path: str("logo_path", live.logo_path),
    contact_email: str("contact_email", live.contact_email),
    links: "links" in p ? { ...linksOf({ ...page, links: {} }), ...(p.links as Record<string, string>) } : live.links,
  }));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ handle: string; message: string; live: boolean } | null>(null);
  const [uploading, setUploading] = useState<"logo" | "banner" | null>(null);
  const [imageError, setImageError] = useState<{ kind: "logo" | "banner"; message: string } | null>(null);

  const publicUrl = (path: string) => `${storageUrl}/storage/v1/object/public/${path}`;

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSaved(null);
  }

  const sendsToReview =
    !isAdmin &&
    page.status === "approved" &&
    (REVIEW_FIELDS.some((key) => form[key].trim() !== live[key].trim()) || !sameLinks(form.links, live.links));
  const pendingFields = Object.keys(p).map((key) => f.fieldLabels[key] ?? key);

  async function upload(kind: "logo" | "banner", e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImageError(null);
    setUploading(kind);
    try {
      const processed = kind === "logo" ? await processLogoImage(file) : await processBannerImage(file);
      const path = `${userId}/${crypto.randomUUID()}.webp`;
      const { error: uploadError } = await createBrowserSupabase()
        .storage.from("page-logos")
        .upload(path, processed, { contentType: "image/webp" });
      if (uploadError) {
        setImageError({ kind, message: c.logoUploadFailed });
        return;
      }
      set(kind === "logo" ? "logo_path" : "banner_path", `page-logos/${path}`);
    } catch (err) {
      setImageError({ kind, message: err instanceof LogoImageError ? imageErrorMessage(err.reason) : c.logoUploadFailed });
    } finally {
      setUploading(null);
    }
  }

  function save() {
    setPending(true);
    setError(null);
    startTransition(async () => {
      const res = await updatePageAction({
        pageId: page.id,
        name: form.name,
        handle: form.handle,
        type: form.type,
        description: form.description,
        logo_path: form.logo_path,
        banner_path: form.banner_path,
        links: form.links,
        contact_email: form.contact_email,
        city: form.city,
      });
      setPending(false);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSaved({
        handle: res.handle,
        live: res.status === "approved",
        message: res.status !== "approved" ? f.savedPending : res.proposalPending ? f.savedProposal : f.saved,
      });
      if (res.handle !== page.handle) router.replace(`/me/pages/${res.handle}/edit`);
      else router.refresh();
    });
  }

  return (
    <form
      className="card flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {pendingFields.length > 0 && !saved ? (
        <div role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning" data-testid="page-edit-proposal">
          <p>
            {f.proposalPending}
            {pendingFields.join(", ")}.
          </p>
          <p className="text-xs">{f.proposalPendingHelp}</p>
        </div>
      ) : null}
      {!isAdmin && proposal.rejectionReason && pendingFields.length === 0 ? (
        <p role="status" className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          {f.proposalRejected}
          {proposal.rejectionReason}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-fg">{f.banner}</span>
        <div className="page-hero-banner" data-testid="page-edit-banner">
          {form.banner_path ? (
            // eslint-disable-next-line @next/next/no-img-element -- images.unoptimized (AGENTS.md Workers constraints)
            <img src={publicUrl(form.banner_path)} alt={f.imageAlt} width={1200} height={300} />
          ) : null}
        </div>
        {!form.banner_path && <p className="text-xs text-fg-muted">{f.bannerNone}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <label className="btn-secondary cursor-pointer">
            {form.banner_path ? f.bannerReplace : f.bannerAdd}
            <input
              type="file"
              className="sr-only"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => upload("banner", e)}
              disabled={uploading !== null}
              data-testid="page-edit-banner-input"
            />
          </label>
          {form.banner_path ? (
            <button type="button" className="nav-link !px-0" onClick={() => set("banner_path", "")}>
              {f.bannerRemove}
            </button>
          ) : null}
        </div>
        {uploading === "banner" && <p className="text-xs text-fg-muted">{c.logoUploading}</p>}
        {imageError?.kind === "banner" && <p className="text-sm text-danger">{imageError.message}</p>}
        <p className="text-xs text-fg-muted">{f.bannerHelp}</p>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-fg">{f.logo}</span>
        <div className="flex flex-wrap items-center gap-4">
          {form.logo_path ? (
            // eslint-disable-next-line @next/next/no-img-element -- images.unoptimized (AGENTS.md Workers constraints)
            <img
              src={publicUrl(form.logo_path)}
              alt={f.imageAlt}
              width={72}
              height={72}
              className="rounded-full bg-surface-2 object-cover"
              data-testid="page-edit-logo"
            />
          ) : (
            <span className="text-xs text-fg-muted">{f.logoNone}</span>
          )}
          <label className="btn-secondary cursor-pointer">
            {f.logoReplace}
            <input
              type="file"
              className="sr-only"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => upload("logo", e)}
              disabled={uploading !== null}
            />
          </label>
        </div>
        {uploading === "logo" && <p className="text-xs text-fg-muted">{c.logoUploading}</p>}
        {imageError?.kind === "logo" && <p className="text-sm text-danger">{imageError.message}</p>}
        <p className="text-xs text-fg-muted">{f.logoHelp}</p>
      </div>

      <Field id="page-name" label={c.name}>
        <input
          id="page-name"
          className="input"
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          maxLength={80}
          required
        />
      </Field>

      <Field id="page-handle" label={c.handle} help={c.handleHelp}>
        <input
          id="page-handle"
          className="input"
          value={form.handle}
          onChange={(e) => set("handle", e.target.value.toLowerCase())}
          maxLength={30}
          required
        />
      </Field>

      <Field id="page-type" label={c.type}>
        <select id="page-type" className="input" value={form.type} onChange={(e) => set("type", e.target.value as PageType)}>
          {PAGE_TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </Field>

      <Field id="page-description" label={c.description} help={c.descriptionHelp}>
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

      <div className="grid gap-4 sm:grid-cols-2">
        {PAGE_LINK_KEYS.map((key) => (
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

      <Field id="page-contact-email" label={c.contactEmail} help={c.contactEmailHelp}>
        <input
          id="page-contact-email"
          type="email"
          className="input"
          value={form.contact_email}
          onChange={(e) => set("contact_email", e.target.value)}
        />
      </Field>

      <Field id="page-city" label={c.city}>
        <select id="page-city" className="input" value={form.city} onChange={(e) => set("city", e.target.value)}>
          <option value="">{f.cityNone}</option>
          {form.city && !cities.some((city) => city.slug === form.city) ? <option value={form.city}>{form.city}</option> : null}
          {cities.map((city) => (
            <option key={city.slug} value={city.slug}>
              {city.name}
            </option>
          ))}
        </select>
      </Field>

      {sendsToReview ? (
        <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning" data-testid="page-edit-review-warning">
          {f.reviewWarning}
        </p>
      ) : null}
      {error && <p className="text-sm text-danger">{error}</p>}
      {saved ? (
        <p role="status" className="text-sm text-success">
          {saved.message}{" "}
          <Link href={saved.live ? `/p/${saved.handle}` : `/me/pages/${saved.handle}`} prefetch={false} className="underline">
            {f.viewPage}
          </Link>
        </p>
      ) : null}

      <button type="submit" className="btn-primary self-start" disabled={pending || uploading !== null}>
        {pending ? f.saving : f.save}
      </button>
    </form>
  );
}
