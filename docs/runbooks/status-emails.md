# Status emails (Resend)

Techhub sends a few service emails (SRS §3.21, FR-MAIL-1..10). Nothing else is sent.

| Kind (`email_outbox.kind`) | When | To | Priority |
|---|---|---|---|
| `page.*`, `event.*`, `organiser_request.*`, `profile.*` decisions | An admin approves, rejects or unpublishes a page or event, decides on an organizer request, or verifies or unverifies an account or page | The page's owners, the submitter, the requester or the account holder | 0 |
| `page.edit_approved`, `page.edit_rejected` | An admin decides on an owner's page edit proposal | The page's owners | 0 |
| `page.member_added` | A page owner or admin adds someone as a page admin (or an admin adds an owner). New page admins are told once the page is approved, at most once per page every 30 days | The new member | 0 |
| `page.owner_changed` | An admin transfers or reassigns a page to someone. Accepting a transfer yourself sends nothing | The new owner | 0 |
| `event.saved_cancelled`, `event.saved_rescheduled` | An event someone marked Interested or Going is canceled, or its start time changes once the change is public | Everyone who marked it, except whoever made the change | 1 |
| `welcome` | A new account finishes onboarding (once per account) | The new user | 2 |

How it works: an `audit_log` trigger (and, for `welcome`, a trigger on `profiles.onboarded_at`)
queues an email in `private.email_outbox`. A pg_cron job (`send-status-emails`, every minute)
posts queued rows to the Resend API through pg_net, using the API key stored in Supabase Vault.
The Worker sends nothing and holds no mail key. Without the Vault secret nothing is sent: emails
stay queued and are deleted after 30 days.

```mermaid
flowchart LR
  A[Admin or owner RPC, event edit] --> B[audit_log row]
  W[Onboarding done] -->|profiles trigger| C
  B -->|trigger| C[(private.email_outbox)]
  D[pg_cron, every minute] --> E[private.send_queued_emails]
  C --> E
  E -->|pg_net POST, key from Vault| F[Resend API]
  F --> G[User inbox]
```

All emails are plain text, except `welcome`, which also has a branded HTML part (the only
user-written text in it is the display name, HTML-escaped).

## Daily cap and priority

Resend Free is 3,000 emails a month and 100 a day, one sending domain, no card. The job sends at
most 95 in any 24 hours, in priority order (0 first, then oldest first). Priority 1 and 2 emails
only go while more than 20 of the day's 95 are left, so a busy signup day or the cancellation of
an event many people marked can't use up the room that decision emails need. What doesn't fit
waits for the next day, except:

- `welcome` emails are dropped (`skipped`, `expired`) after 3 days.
- Saved-event emails are dropped once the event has ended, or, for a date change, once the event
  is canceled. Several date changes before the email goes out update the one queued email.

If the daily cap is regularly full, the options are Resend Pro (paid) or turning off `welcome`
first. In-app notifications (SRS §3.22) carry the same events without a cap.

## Who does this

The lead, once, during production setup (after `techhub.exposition.lk` exists and the first `v*`
release has migrated prod). DNS is in the `exposition.lk` zone in Sasi's Cloudflare account.
Coding agents never do these steps (AGENTS.md rule 10).

## 1. Resend account and domain

1. Sign up at resend.com with the team account (not a personal inbox). Free plan.
2. Domains > Add domain: `techhub.exposition.lk`. Pick the region closest to Sri Lanka that the
   dashboard offers (Tokyo, `ap-northeast-1`, at the time of writing).
3. Resend shows three records. Add them in Cloudflare > `exposition.lk` > DNS > Records, exactly
   as shown (copy the values from Resend; the shapes are):

   | Type | Name (in the `exposition.lk` zone) | Value |
   |---|---|---|
   | TXT | `resend._domainkey.techhub` | the DKIM key Resend shows (`p=MIGf...`) |
   | MX | `send.techhub` | `feedback-smtp.<region>.amazonses.com`, priority 10 |
   | TXT | `send.techhub` | `v=spf1 include:amazonses.com ~all` |

   These live on subdomains, so they don't touch any existing `exposition.lk` mail (MX or SPF on
   the apex). TXT and MX records are never proxied.
4. Add DMARC for the subdomain:

   | Type | Name | Value |
   |---|---|---|
   | TXT | `_dmarc.techhub` | `v=DMARC1; p=none; rua=mailto:privacy@exposition.lk` |

   If `exposition.lk` already has a `_dmarc` record, this one overrides it for the subdomain only.
   After two to four weeks of clean reports, change `p=none` to `p=quarantine`.
5. Back in Resend, Verify. It can take a few minutes after the records are added.

## 2. API key into Supabase Vault (prod)

1. Resend > API Keys > Create: name `techhub-prod`, permission **Sending access**, domain
   `techhub.exposition.lk`. Copy it once.
2. Supabase dashboard, `techhub-prod` > Project Settings > Vault > Add new secret:
   name `resend_api_key`, value the key. Use the Vault screen, not the SQL editor, so the key
   doesn't land in query history. Don't paste it anywhere else (chat, issues, `.env`).
3. Optional: a secret `email_from` overrides the sender
   (default `Techhub <notifications@techhub.exposition.lk>`).

The cron job picks the key up within a minute. Emails queued before the key existed (up to 30
days old) go out then, so check the queue first (below) and delete stale rows if needed.

Dev: leave `resend_api_key` unset on `techhub-dev`, so dev never mails real people. To test on dev,
add it, approve something of a test account, then delete the secret.

## 3. Check it works

On prod, approve a test page or event owned by a second account you control, then in the SQL
editor:

```sql
select id, kind, priority, status, attempts, last_error, created_at, sent_at
from private.email_outbox order by id desc limit 20;
```

Backlog by priority (what is waiting for room in the cap):

```sql
select priority, kind, count(*) from private.email_outbox
where status = 'queued' group by 1, 2 order by 1, 2;
```

`sent` means Resend accepted it; Resend > Emails shows delivery. `failed` with a 4xx in
`last_error` usually means the domain isn't verified or the key lacks access. Rows stuck in
`queued` mean the key is missing or the daily cap is reached (for priority 1 and 2, the cap minus
the 20 kept for decision emails).

## Rotating or stopping

- Rotate: create a new Resend key, update the Vault secret, delete the old key in Resend.
- Stop all sending at once: delete the `resend_api_key` secret. Emails queue until it's back.
- The job itself: `select * from cron.job where jobname = 'send-status-emails';`
