# "Listed on Techhub" snippet and Exposition site links (FR-SEO-13, T1.5, #101)

Draft copy and markup. Nothing here is wired into the app yet.

## Why

Techhub lives on a subdomain, so it inherits only part of exposition.lk's authority. Links from
organisers' own pages and from exposition.lk are the cheapest way to make up for it (FR-SEO-13).

## 1. Exposition site (for whoever manages exposition.lk)

Add a plain link to `https://techhub.exposition.lk`:

- **Navigation:** label `Techhub`.
- **Footer:** label `Tech events in Sri Lanka`, linking to `https://techhub.exposition.lk`.

Add it only once `techhub.exposition.lk` serves production (DNS is still pending), so the link
never points at a dead host.

Rules: a normal `<a href>` (no `rel="nofollow"`, no JavaScript-only navigation), present in the
server-rendered HTML of every page, with the production origin spelled exactly as above.

## 2. "Listed on Techhub" snippet for organisers

Shown to the event owner once the event is approved (see §3 for where), with a copy button. Three formats, each pointing at the event's canonical page `https://techhub.exposition.lk/e/<slug>`.

### Copy

- Heading: `Link to your listing`
- Help text: `Add this to your website, newsletter or registration page. It helps people find your event, and helps search engines find Techhub.`
- Button: `Copy HTML` / `Copy Markdown` / `Copy text link`
- Confirmation: `Copied`

### HTML badge (text only, inline styles, no images, no scripts, no tracking)

```html
<a href="https://techhub.exposition.lk/e/EVENT-SLUG"
   style="display:inline-block;padding:8px 14px;border:1px solid #c9a25f;border-radius:8px;background:#0c0c0c;color:#c9a25f;font:600 14px/1.2 system-ui,sans-serif;text-decoration:none">
  Listed on Techhub
</a>
```

Gold `#c9a25f` on `#0c0c0c` is the site's own accent pair (contrast ratio above 8:1). It is text
rather than an image so it stays readable with images off, needs no hosting, and gives the link
real anchor text.

### Markdown

```markdown
[Listed on Techhub](https://techhub.exposition.lk/e/EVENT-SLUG)
```

### Plain text (email, social bios)

```text
Find this event on Techhub: https://techhub.exposition.lk/e/EVENT-SLUG
```

## 3. Placement

Techhub sends no emails or notifications (SRS §1 scope, OI-11), and an admin approves events
later, so there is no "approval screen". The snippet goes where the owner comes back to:

1. **`/me/submissions`**: a "Share your listing" panel on each **approved** row.
2. **Submit confirmation** (the `/submit` flow, #26): only when the event was auto-approved for a
   trusted submitter (FR-VER-2), since only then does the link already resolve.
3. **Page (organiser) profile**: one snippet pointing at the organiser's page
   `https://techhub.exposition.lk/p/<handle>`, for organisers with several events.

Only offer it for `approved` events, since the link must resolve (a pending event 404s publicly).
Not on `/me/events/[slug]`: that is the private preview of pending and rejected events.

## 4. Implementation notes for the UI (T1.5)

- Build the URL from `canonicalUrl()` in `src/lib/canonical.ts` so it always uses the production origin.
- Treat the slug and handle as untrusted even though they are slugs: `encodeURIComponent` them as
  URL path segments, and HTML-attribute-escape the whole URL in the HTML format, because the
  organiser pastes it into other people's sites.
- Strings go in `src/lib/messages/en.ts`, as for the rest of the UI.
- No new permissions or tables are needed, so no `supabase/` change.
