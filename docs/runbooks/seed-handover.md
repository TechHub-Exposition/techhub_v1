# Seeded events: "Added by Techhub" and handover (FR-PAGE-6, OI-8)

Seeded events are listed under their real organiser's page, owned by Techhub until the organiser
takes it over. Visitors see the organiser's name with an **Added by Techhub** badge, and the page
and event say how to take it over (`/contact`).

## How it works

- `pages.added_by_techhub` (migration `20261214020000`) is publicly readable; no API role can
  write it. The seed importer sets it on every page it **creates**. Pages that already exist are
  linked as they are and are never flagged.
- Any change of page owner (Admin > Pages > reassign owner, assisted transfer, accepted transfer)
  runs `private.apply_transfer`, which clears the flag and moves the page's events submitted by the
  old owner to the new one. One reassign per page hands everything over.
- An event without a `host_page` is never labelled and has to be transferred on its own, so every
  prod seed row sets `host_page` (and `host_page_name` for a new page).

## One-time setup [Admin]

The shared Techhub admin account is the seed owner (decided 2026-12-14). In `/me`, set its handle
to `techhub` and its display name to `Techhub`. Names containing "techhub" are reserved; only
admins can take them. Anything this account comments or reacts with shows as Techhub.

Use its profile id as `by` in Actions > Seed import.

## Handing a page to its organiser [Admin]

1. The organiser asks through an **official channel**: the club's or company's own email domain,
   a DM from their official Facebook/LinkedIn/Instagram page, or their university staff advisor.
   A personal or generic Gmail address alone is not proof; confirm through the page DM or a staff
   contact. A message to Techhub saying "this is my club" is not enough.
2. They sign in to Techhub once (Google) and send their `@handle` **through that same channel**.
3. Admin > Pages > the page > reassign owner: from the Techhub account to their handle, reason
   e.g. `Claim verified via <channel> on <date>`. The reason goes to the audit log.
4. Check the page: the badge is gone and its events now list them as submitter. Verification
   (the tick) is separate (FR-VER); grant it only on its own criteria.

There is no self-serve "Claim" button on purpose: anyone could press it in someone else's name,
so it would add a spoofing surface while the admin still has to verify by hand.
