# Techhub wiki

Techhub is one place to discover every tech event in Sri Lanka. It is part of Exposition, an
initiative of IMSSA, University of Kelaniya, and is run by a student team that changes over time.
This wiki is written for the next person who has to run it.

| | |
|---|---|
| Live site | https://techhub.exposition.lk |
| Staging | https://techhub-dev.techhub-exposition.workers.dev (test data) |
| Status page | https://techhub-exposition.betteruptime.com |
| Code | https://github.com/TechHub-Exposition/techhub_v1 |

## Where to start

| You are | Read, in this order |
|---|---|
| A new developer | [Getting started](Getting-Started), [Architecture](Architecture), [Database guide](Database-Guide) |
| An OC admin who approves events | [Product guide](Product-Guide), [Admin guide](Admin-Guide) |
| The next lead | [Handover](Handover), [Accounts and access](Accounts-and-Access), [Operations](Operations) |
| Someone with a broken site | [Troubleshooting](Troubleshooting) |

## Four things to know first

1. **The database decides who can do what.** The Supabase key in the browser is public. A rule that exists only in the website's code protects nothing.
2. **`main` is staging; production needs a button.** A merge updates staging. Only **Actions > Release**, approved by the lead, updates the live site.
3. **Everything runs on free plans.** That is why public pages are cached for an hour and why an occasional cold page fails. Read [the limits](Architecture#limits-that-shape-the-design) before changing caching.
4. **No secrets in this wiki or the repository.** Both are public. Record who holds what, never the value.

## How the documentation fits together

This wiki explains and points. The exact steps live in the repository, next to the code they describe.

| Source | Holds |
|---|---|
| [`docs/runbooks/`](https://github.com/TechHub-Exposition/techhub_v1/tree/main/docs/runbooks) | Step-by-step operations |
| [`docs/decisions/`](https://github.com/TechHub-Exposition/techhub_v1/tree/main/docs/decisions) | Why the big technical choices were made |
| [`AGENTS.md`](https://github.com/TechHub-Exposition/techhub_v1/blob/main/AGENTS.md) | Code and security rules, for people and coding agents |
| [`CONTRIBUTING.md`](https://github.com/TechHub-Exposition/techhub_v1/blob/main/CONTRIBUTING.md) | Branches, pull requests, tests |
| SRS and threat model | Requirements and security analysis. Ask the lead; they are not in this repository |

Codes such as `FR-SUB-8`, `NFR-REL-1` and `SEC-5` in the code and docs are requirement numbers from the SRS.
