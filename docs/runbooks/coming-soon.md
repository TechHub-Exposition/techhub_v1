# Coming-soon gate (pre-launch)

`techhub.exposition.lk` can show a single "coming soon" page to the public while the team keeps
using the real site. Code: `src/lib/coming-soon.ts`, called first in `src/middleware.ts`.

## How it works

- **On** while the Worker secret `COMING_SOON_KEY` is set on the prod Worker (`techhub`). **Off**
  when the secret is deleted. Dev (`techhub-dev`) and previews never have it, so they stay open.
- Visitors get a countdown page to the launch on every URL. The launch time is the Worker secret
  `COMING_SOON_LAUNCH_AT` if it is set to an ISO time with an offset (e.g.
  `2026-12-21T18:00:00+05:30`), otherwise `LAUNCH_AT` in `src/lib/coming-soon.ts`
  (21 December 2026, 6:00 PM Sri Lanka time). An invalid value falls back to the default. At zero it shows "We're live" with a link to `/`; that only
  opens the site once the gate is turned off, so delete the secret at launch time. The page is
  self-contained (inline CSS and script, Satoshi from `public/fonts`, no third-party hosts): HTTP 200, `X-Robots-Tag: noindex, nofollow`,
  `Cache-Control: private, no-store`, and Open Graph tags so a shared link still unfurls.
  200 + noindex rather than 503, because the gate may last weeks and Google treats a long 503 as an
  outage.
- Still reachable for everyone: `/robots.txt`, `/api/revalidate` (seed import), the IndexNow key
  file `/{key}.txt`, and static files under `/images`, `/og` and `/fonts`.
- Testers open **`https://techhub.exposition.lk/preview?key=<COMING_SOON_KEY>`** once per browser.
  It sets an httpOnly cookie (a SHA-256 of the key, 30 days) and redirects to `/` so the key leaves
  the address bar. Add `&next=/e/<slug>` to land on a page. Sign-in, admin, everything works as
  normal with the cookie. `/preview?exit=1` removes the cookie.
- A wrong or missing key shows the coming-soon page; nothing says a bypass exists.
- No admin auto-bypass: it would need a session and DB check on every request (10 ms CPU limit).
  Admins use the same link.
- This hides the site, it is not access control. RLS still guards data, and the Supabase Data API
  is reachable with the public key as always.

## Turn it on

Needs a prod release that contains this code (Actions > Release).

1. Generate a key (at least 24 characters; shorter keys keep the site gated but unlock nobody):
   `openssl rand -base64 32 | tr -d '/+=' | cut -c1-32`
2. Cloudflare dashboard, exposition.lk account > Workers & Pages > `techhub` > Settings >
   Variables and Secrets > Add > type **Secret**, name `COMING_SOON_KEY`, value from step 1 >
   Deploy. Or locally: `pnpm exec wrangler secret put COMING_SOON_KEY --env prod`
   (with `CLOUDFLARE_ACCOUNT_ID` set to the exposition.lk account).
3. Check in a private window: `/` shows coming soon; the preview link opens the real site.
4. Share the preview link with testers privately (not in a public issue or the repo).

Secrets survive later releases (`wrangler deploy` keeps them), so the gate stays on across releases.

## Move the launch

Set (or change) the secret `COMING_SOON_LAUNCH_AT` on `techhub`, type **Secret** so later releases
keep it, value like `2026-12-21T18:00:00+05:30`. Takes effect at once; no release. It is not
sensitive; it is a secret only because plain dashboard variables are wiped by the next deploy.

## Rotate the key (revoke testers)

Replace the secret's value. Every existing tester cookie stops working; send the new link.

## Turn it off (launch)

Delete `COMING_SOON_KEY` from the `techhub` Worker (dashboard, or
`pnpm exec wrangler secret delete COMING_SOON_KEY --env prod`). Takes effect at once; no release.
Then submit the sitemap in Search Console so Google recrawls the pages it saw as noindex.
