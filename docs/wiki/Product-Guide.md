# Product guide

What Techhub does, and the rules behind it.

## Goals

1. **Be found on Google.** Someone searching for a tech event in Sri Lanka should find it on Techhub.
2. **Send people to organizers.** Techhub lists the facts and links to the organizer's own site. It does not sell tickets or take registrations.

Judge a new feature against these two before building it.

## Who can do what

| | Visitor | Member | Organizer | Page admin | Techhub admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Browse, search, calendar, share | ✓ | ✓ | ✓ | ✓ | ✓ |
| Read all comments | First 3 | ✓ | ✓ | ✓ | ✓ |
| Interested / Going, comment, follow, report | | ✓ | ✓ | ✓ | ✓ |
| Create a page | | | ✓ | | ✓ |
| Submit events for a page | | | Own pages | That page | ✓ |
| Edit a page's details | | | Own pages | | ✓ |
| Approve, reject, moderate | | | | | ✓ |

- A **member** signs in with Google or LinkedIn. There are no passwords. The minimum age is 16.
- An **organizer** is a member whose request an admin approved.
- A **page admin** is added by the page's owner. This is how students help run a club's page.
- **Edit event** on an event and **Edit page** on a page show only to the people who can use them.
- A **Techhub admin** is added by the lead with SQL. Nobody can become one through the site.

The code and database spell it `organiser`; the site says "organizer". Both are intentional.

## From idea to listed event

```mermaid
flowchart LR
  A[Request organizer account] -->|admin approves| B[Create a page]
  B -->|admin approves| C[Submit an event]
  C -->|admin approves| D[Event is public]
```

Events from a **verified** page skip the last review and go public at once. Admins see them
afterwards under **Published without review**.

## Life of an event

```mermaid
stateDiagram-v2
  [*] --> Pending: submitted
  [*] --> Approved: created by an admin or a verified page
  Pending --> Approved: admin approves
  Pending --> Rejected: admin rejects, with a reason
  Rejected --> Pending: owner fixes and resubmits
  Approved --> Pending: a sensitive change is made
  Approved --> Canceled: owner or admin cancels
```

- A sensitive change is one to the title, type, date, place, price, cover or links. Edits to the description publish at once.
- "Ended" is worked out from the end time. Ended events stay public, because people search for them.
- A change to an approved page's name, handle, type, logo, links or contact email waits for review while the page stays up.

## Pages for groups that have not joined yet

Techhub adds some events itself. Their pages carry an **Added by Techhub** badge until the real
organizer takes over. See [handing over a page](Admin-Guide#hand-a-page-to-its-real-organizer).

## Emails and notifications

Techhub emails people about decisions on their pages and events, role changes, changes to events they
saved, and once to welcome them. It sends no marketing. The same news appears under the bell, with
event reminders and comment replies.

## Not built

- **Articles:** the database table exists, but there are no screens.
- **Out of scope so far:** ticketing, payments, promoted events, push notifications, Sinhala and Tamil, native apps.
