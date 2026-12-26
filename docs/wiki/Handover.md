# Handover

How one batch passes Techhub to the next. The outgoing lead owns this page and works through it with
the incoming lead.

**The handover is finished when the new team has shipped a release and restored a backup without
help**, not when the documents have been read.

```mermaid
flowchart LR
  A["1. Choose<br/>the new team"] --> B["2. New team<br/>ships code"] --> C["3. Transfer<br/>accounts"] --> D["4. New lead<br/>runs production"] --> E["5. Replace keys,<br/>remove old access"]
```

Do the steps in order. In particular, do not remove anyone before step 5: some keys belong to a
person's login and stop working when that person is removed.

## 1. Choose the new team

- [ ] A **lead**, who approves releases and database changes. They need to be comfortable with SQL.
- [ ] A **second production holder**, so one person's absence never blocks a recovery.
- [ ] Developers.
- [ ] Two **OC admins**, who review events. They do not have to be developers.
- [ ] Everyone has two-factor sign-in on.
- [ ] Agree whether the outgoing lead stays on as an adviser, and what they still decide. See [if the outgoing lead stays](#if-the-outgoing-lead-stays-as-an-adviser).

## 2. The new team ships code

- [ ] Each developer completes [Getting started](Getting-Started) and merges a small change.
- [ ] The new lead reviews pull requests alongside the outgoing lead.
- [ ] The new lead writes one migration with its tests.
- [ ] New admins clear the queues with a current admin beside them, using the [Admin guide](Admin-Guide).
- [ ] Anything confusing gets fixed in these docs, by the person who was confused.

## 3. Transfer accounts

- [ ] The outgoing lead fills in a private copy of the table in [Accounts and access](Accounts-and-Access) with the current owner of each account.
- [ ] The new lead is added to every service and **signs in to each one** while both are present.
- [ ] The new lead opens a real backup with their own copy of the backup key.
- [ ] Current copies of the SRS, threat model and design files are in the organization's private repository, not in someone's personal account.
- [ ] Open issues are reviewed: close what nobody will do, explain the rest.

## 4. The new lead runs production

The outgoing lead watches and does not touch the keyboard.

- [ ] Run a [release](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/release.md) from start to finish.
- [ ] Do a [restore drill](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/backup-restore.md) and add a row to its log.
- [ ] Send a test alert and see it arrive on the new lead's phone.
- [ ] Find a server error in Cloudflare's logs.
- [ ] Practice a Worker rollback, then return to the current version. Pick a release that had no migrations.

## 5. Replace keys and remove old access

Replace first, check, then remove.

**In GitHub**
- [ ] Make the new lead the required reviewer on the `production` environment. Without this, nobody can approve a release.
- [ ] Put the new lead in `.github/CODEOWNERS`.
- [ ] Update the `ALERT_ASSIGNEES` variable in the `monitoring` environment.
- [ ] Update the bypass list of the `v*` tag rule, if there is one.
- [ ] The new lead makes a small edit to the `cron` line of each scheduled workflow. GitHub emails failures to whoever last changed it.

**Keys**
- [ ] Recreate every key in [keys that stop when a person leaves](Accounts-and-Access#keys-that-stop-when-a-person-leaves) from the new lead's login.
- [ ] Reset the production database password, and update it in GitHub's `production` and `backup` environments and in Infisical.
- [ ] Replace the remaining secrets the old team could read: Resend, Turnstile, the revalidation secret, the storage cleanup key and the ntfy topic.
- [ ] Create a new backup key pair for future backups. **Keep the old private key** until the last backup made with it has expired.
- [ ] Reset the dev database password.

**Prove it still works**
- [ ] Release a `patch`. Then run Backup, Backup Storage, Usage alert and Security alert by hand from the Actions tab, and open each result.
- [ ] Submit a test event and check that the bot check passes and the email arrives.

**Remove**
- [ ] Remove everyone who is leaving from every service, and their rows from `user_roles`. An adviser keeps only the access listed below.
- [ ] Release a `patch` once more, to prove nothing depended on them.

**What the public sees**
- [ ] Update the contact people on the FAQ page (`src/lib/messages/en.ts`).
- [ ] Point `privacy@exposition.lk` to the new team and send a test.

## If the outgoing lead stays as an adviser

The handover still happens in full, including step 5. Otherwise the new lead never really runs the
project, and it breaks when the adviser finally leaves.

| | Adviser |
|---|---|
| Decides | Nothing alone. The new lead approves releases and database changes |
| Helps with | Reviewing risky pull requests, incidents, and why things were built this way |
| Keeps | GitHub access without admin rights, the status page, and the private documents |
| Gives up | GitHub owner, being the `production` reviewer, production logins, and the keys made from their own login |

If the new team has no second production holder yet, the adviser can fill that role. Write it down,
and end it when someone from the new team takes over. When the adviser leaves for good, remove their
remaining access that day.

## What we would tell you over coffee

- **Do not weaken a database rule to make a feature work.** If the site gets "permission denied", the rule is usually right.
- **Backups can fail quietly.** A green run is not proof. Open one.
- **Be careful with caching.** Reading a cookie on a public page can show one user's data to another, and short refresh times use up the daily quota.
- **An empty site is the biggest risk, not a broken one.** Techhub is useful only if events are on it. Keep the admins active and keep asking clubs to post.
- **Say no to features.** Check them against the two goals in the [Product guide](Product-Guide#goals).
- **Coding agents helped build this.** Review what they write as you would a junior developer's work, above all SQL.

## Handover log

| Batch | From | To | Finished | Notes |
|---|---|---|---|---|
| | | | | |
