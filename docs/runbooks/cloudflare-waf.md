# Cloudflare firewall (WAF) on exposition.lk, Free plan

One-time setup by whoever has Administrator (or Zone > Firewall Services: Edit) on the Exposition
OC Cloudflare account that holds the `exposition.lk` zone (setup-accounts §8). Everything here is
on the Free plan. Nothing in this repo changes Cloudflare settings; this is all done in the
dashboard.

## What the firewall covers, and what it doesn't

```mermaid
flowchart LR
  B[Browser] -->|techhub.exposition.lk| CF[Cloudflare edge<br/>DDoS, Free Managed Ruleset,<br/>rate limiting rule]
  CF --> W[Worker techhub]
  W -->|publishable key + user JWT| SB[Supabase API<br/>&lt;ref&gt;.supabase.co]
  A[Attacker script] -->|publishable key| SB
  A -->|flood pages| CF
```

- **Covered:** everything sent to `techhub.exposition.lk`: pages, Server Actions, `/auth/callback`,
  `/api/*`. Protects the Workers Free quota (100,000 requests/day) and the OAuth callback.
- **Not covered:** direct calls to the Supabase API. Those go to `<ref>.supabase.co`, which is
  Supabase's own Cloudflare, not our zone. RLS stops them from reading or writing what they
  shouldn't, Supabase's Auth rate limits cap sign-in abuse, and the hourly Security alert
  workflow (`alerts-and-keys.md` §6) tells you when they spike. No Cloudflare rule can help there.

## 1. Free Managed Ruleset: check it's on

Cloudflare deploys it by default on Free zones. It blocks well-known exploit patterns (Log4Shell,
common CMS exploits) and has never matched anything Techhub legitimately sends.

1. Cloudflare > `exposition.lk` > **Security** > **Security rules** (older dashboards: Security > WAF)
   > **Managed rules**.
2. **Cloudflare Free Managed Ruleset** should show **Enabled**. If it's off, enable it with the
   default action. Don't add exceptions unless a real Techhub request is blocked (step 5 shows how
   to check).

## 2. The one rate limiting rule

Free allows one rate limiting rule, matched on the URL path only (no method), counted per IP, over
10 seconds, with a 10-second block. Server Actions POST to the page's own path, so they can't be
singled out without also counting page views; they are protected by sign-in, Zod, Turnstile on the
public forms, and RLS.

So the rule goes on the paths an attacker can hammer cheaply and a person never hits often:

| Path | Why |
|---|---|
| `/auth/` (the OAuth callback) | Every hit makes the Worker exchange a code with Supabase Auth. A person hits it once per sign-in. |
| `/login` | Start of sign-in. A person loads it once or twice. |
| `/submit` | The event form and its Server Action (SRS SEC-15). Also behind sign-in, Turnstile and the 5/day limit in Postgres. |
| `/api/` (feed, revalidate) | `/api/feed` is infinite scroll (one call per page of events); `/api/revalidate` is called by the seed import only. |
| `/indexnow/` | The IndexNow key file; search engines fetch it rarely. |

Steps:

1. `exposition.lk` > **Security** > **Security rules** > **Create rule** > **Rate limiting rules**.
2. **Rule name:** `techhub sensitive paths`.
3. **If incoming requests match:** click **Edit expression** and paste:

   ```
   (http.request.uri.path in {"/login" "/submit"} or starts_with(http.request.uri.path, "/auth/") or starts_with(http.request.uri.path, "/api/") or starts_with(http.request.uri.path, "/indexnow/"))
   ```

   If the editor rejects `starts_with` on this plan, use the builder: Field **URI Path**, Operator
   **equals** for `/login` and `/submit`, **starts with** for the other three, joined with **Or**.

   Free rate limiting rules can match on the path only, not the hostname, so the rule applies to
   every hostname in `exposition.lk`. Before deploying, ask whoever runs the main Exposition site
   whether it has its own `/login`, `/submit`, `/auth/` or `/api/` paths. If it does, 30 requests per
   10 seconds per IP is still far above what a person sends, but tell them the rule exists.
4. **With the same characteristics:** IP (the only choice on Free).
5. **When rate exceeds:** Requests **30**, Period **10 seconds**.
6. **Then take action:** **Block**. Duration: **10 seconds** (the only choice on Free).
7. **Deploy**.

**Why 30 per 10 seconds, and not lower.** Students on campus Wi-Fi share one public IP. A lecture
hall told "sign in now" sends dozens of `/auth/callback` hits from that one IP within seconds. 30 per
10 seconds still stops a script (which sends hundreds) and the block lasts only 10 seconds. If the
alert below shows real users blocked during an event, raise it to 60.

**Not recommended: a rule on every path.** It would protect the quota from a single-IP flood, but
one page view is several requests (the page, `_rsc` prefetches for every visible event link,
`/_next/static` files, cover images), and campus NAT multiplies that. Cloudflare's automatic DDoS
protection (always on, Free) already absorbs large floods. If a single-IP flood ever burns the quota
(the Usage alert tells you), move this rule to `not starts_with(http.request.uri.path, "/_next/")`
with a much higher limit, as a temporary measure.

## 3. Settings to leave alone

| Setting | Keep | Why |
|---|---|---|
| **Bot Fight Mode** (Security > Bots) | **On** (SRS SEC-15), then verify | It challenges automated clients that aren't verified bots, which cuts scraper traffic against the Workers quota. On Free it can't be skipped for a path or a client, so check two things the day you turn it on: Better Stack stays green, and Actions > Seed import's revalidate step still gets a 200. If Better Stack goes red, turn Bot Fight Mode off (false outage alerts are worse than the quota it saves). A failing revalidate only means imported events appear within the hourly refresh instead of at once. Search engines and WhatsApp/LinkedIn link previews are verified bots and pass. |
| **Security Level / "I'm Under Attack" mode** | Default; Under Attack only during a real flood, then off | It shows a JavaScript challenge to every request: browsers pass (OAuth sign-in still works), but Better Stack, the seed import's revalidate call, IndexNow and link previews (WhatsApp, LinkedIn) fail while it's on. Expect Better Stack to report "down" while it's on. |
| **Browser Integrity Check** | On (default) | Harmless for Techhub. |
| **Email Routing / MX records** | Unchanged | WAF rules don't touch email. Resend sends from Supabase straight to `api.resend.com`, so no inbound request to the zone is involved. Don't edit the Resend SPF/DKIM/DMARC records. |

Nothing here affects Google or LinkedIn sign-in: the providers redirect to Supabase, and Supabase
redirects the browser to `/auth/callback`, a normal browser request well under the limit.

## 4. DNSSEC (optional, recommended)

Signs the zone so nobody can forge `techhub.exposition.lk` DNS answers (for example on a hostile
Wi-Fi resolver). Free.

1. Find out who the `exposition.lk` registrar is and whether its control panel accepts DS records.
   `.lk` domains are registered through LK Domain Registry or a reseller; if there is no DS
   field, stop here: DNSSEC can't be completed and nothing is lost.
2. `exposition.lk` > **DNS** > **Settings** > **DNSSEC** > **Enable DNSSEC**. Cloudflare shows a DS
   record (key tag, algorithm 13, digest type 2, digest).
3. Add exactly that DS record at the registrar. Status in Cloudflare turns **Success** within a
   day or two.
4. **The one way this causes an outage:** moving the zone away from Cloudflare (or changing
   nameservers) while the DS record is still at the registrar. Before any nameserver change:
   remove the DS record at the registrar, wait 24 hours, then disable DNSSEC in Cloudflare.
   Write this into whatever notes the OC keeps for the domain.

Resend, Search Console TXT records and Better Stack are unaffected: they read DNS through normal
resolvers, which validate the signatures.

## 5. Check it works, and watch it

1. From your laptop (not campus Wi-Fi), send 40 quick requests to a covered path:

   ```bash
   for i in $(seq 1 40); do curl -s -o /dev/null -w '%{http_code} ' https://techhub.exposition.lk/login; done; echo
   ```

   Expect `200`s, then `429`s after about 30. Wait 10 seconds: `/login` loads again.
   If every request returns `403` from the start, that's Bot Fight Mode challenging `curl`, not the
   rule: hold F5 on `https://techhub.exposition.lk/login` in a browser for a few seconds instead.
2. **Security** > **Events** (older dashboards: Security > Overview / Events): the blocks show
   under the rule name. Free keeps a short history (about a day). Check it after the first big
   event on campus. If you see blocks from an IP during a session you ran, raise the limit.
3. Sign in with Google and LinkedIn once to confirm nothing else changed.
4. Better Stack status page stays green.

## Undo

Security > Security rules > the rule > **Disable** (or delete). Takes effect within seconds. DNSSEC:
remove the DS at the registrar first, wait a day, then disable in Cloudflare.
