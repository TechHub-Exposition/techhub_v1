# Accounts and access

Every service Techhub depends on. **This page is public: roles only, no names, emails or keys.** The
lead keeps the filled-in version, with the owner of each account, somewhere private.

## Services

| Service | Used for | Breaks if lost | How to hand it over |
|---|---|---|---|
| **GitHub** organization | Code, releases, backups, alerts | Everything stops moving; the site stays up | Add the new lead as an organization owner |
| **Cloudflare**, Exposition's account | Live site, `exposition.lk` DNS, firewall | Cannot release or change DNS | The account owner (Exposition OC) adds the new lead as Administrator |
| **Cloudflare**, Techhub's account | Staging, previews, Turnstile | Staging and the bot check settings | Add the new lead as Super Administrator |
| **Supabase** organization | Both databases, sign-in, images, Vault | All data | Add the new lead as an owner |
| **Google Cloud** project | "Continue with Google" | Google sign-in cannot be repaired | Add the new lead as project owner |
| **LinkedIn** developer apps (2) | "Continue with LinkedIn" | LinkedIn sign-in cannot be repaired | Add the new lead as an app admin. The apps were made from a **personal account** |
| **Resend** | Status emails | Emails stop | Add the new lead to the team, or hand over the team login |
| **Infisical** | Production secrets | Secrets have to be reset one by one | Add the new lead to the project |
| **Backup key** (`age`) | Opening backups | **Every existing backup is unreadable** | Give the new lead the offline copy, and test it |
| **healthchecks.io**, **Better Stack** | Noticing failures | Problems go unnoticed | Add the new lead, change the alert contacts |
| **ntfy** topic | Phone alerts | Same | Create a new topic. Update it in GitHub, on the Worker, in Vault and in healthchecks.io |
| **Search Console**, Bing | Google visibility | Search data | Add the new lead as an owner |
| `privacy@exposition.lk` | Legal and security contact | We miss legal requests | Change where it forwards, send a test |
| **@techhub** account on the site | Owns pages added by Techhub | Cannot hand those pages over | Hand over its Google login, with its second factor |
| **Private documents** | SRS, threat model, designs | The reasons behind the product | Put current copies in the organization's private repository |

## Who should have what

| Role | GitHub | Staging services | Production services | Admin on the site |
|---|---|---|---|---|
| Lead | Owner | Yes | Yes | No |
| Second production holder | Write | Yes | Yes | No |
| Developer | Write | Dev only | No | No |
| OC admin | None | No | No | Yes |

- Always have **two** people with production access. One is a single point of failure; more is a risk.
- Anyone with Write on GitHub can start jobs that use production data. Give it only to people you trust.
- Use a passkey or security key on every account.

## Keys that stop when a person leaves

These are normally created from a **person's** login. Removing that person breaks them without
warning, so make the replacement first.

| Key | Where it is stored | What fails |
|---|---|---|
| Cloudflare deploy token, production | GitHub `production` environment | Releases |
| Cloudflare preview token | GitHub `preview` environment | Pull request previews |
| Cloudflare analytics tokens (2) | GitHub `monitoring`; Worker secret | Usage alert; Admin > Analytics |
| Supabase logs token | GitHub `monitoring` environment | Security alert |

What each key can do: [key audit](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/runbooks/alerts-and-keys.md#key-audit-d1).
Settings of each service: [setup-accounts](https://github.com/TechHub-Exposition/techhub_v1/blob/main/docs/setup-accounts.md).
