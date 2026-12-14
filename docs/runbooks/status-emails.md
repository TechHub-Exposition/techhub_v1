# Status emails (Resend)

Techhub emails a user when an admin decides on something of theirs (SRS §3.21, FR-MAIL-1..6):
page or event approved, rejected or unpublished; organiser request approved or declined; account or
page verified or unverified. Nothing else is sent.

How it works: an `audit_log` trigger queues a plain-text email in `private.email_outbox`. A
pg_cron job (`send-status-emails`, every minute) posts queued rows to the Resend API through
pg_net, using the API key stored in Supabase Vault. The Worker sends nothing and holds no mail key.
Without the Vault secret nothing is sent: emails stay queued and are deleted after 30 days.

```mermaid
flowchart LR
  A[Admin RPC] --> B[audit_log row]
  B -->|trigger| C[(private.email_outbox)]
  D[pg_cron, every minute] --> E[private.send_queued_emails]
  C --> E
  E -->|pg_net POST, key from Vault| F[Resend API]
  F --> G[User inbox]
```

Limits: Resend Free is 3,000 emails a month and 100 a day, one sending domain, no card. The job
sends at most 95 in any 24 hours; extra emails wait for the next day.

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
select id, kind, status, attempts, last_error, created_at, sent_at
from private.email_outbox order by id desc limit 20;
```

`sent` means Resend accepted it; Resend > Emails shows delivery. `failed` with a 4xx in
`last_error` usually means the domain isn't verified or the key lacks access. Rows stuck in
`queued` mean the key is missing or the daily cap is reached.

## Rotating or stopping

- Rotate: create a new Resend key, update the Vault secret, delete the old key in Resend.
- Stop all sending at once: delete the `resend_api_key` secret. Emails queue until it's back.
- The job itself: `select * from cron.job where jobname = 'send-status-emails';`
