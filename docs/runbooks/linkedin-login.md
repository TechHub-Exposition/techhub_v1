# LinkedIn login (FR-AUTH-1, -10, -11)

The code is already done: the login sheet has "Continue with LinkedIn" (`provider=linkedin_oidc`),
`signInWithProvider` accepts it, `supabase/config.jsonc` enables `linkedin_oidc` locally, the CSP
allows `media.licdn.com` avatars, and the profile trigger reads LinkedIn's `name` and `picture`
claims. What is left is accounts and dashboard settings, below. No code change is needed unless a
test in step 6 fails.

Everything here is free. Nobody pastes the client secret into chat, a coding agent or the repo.

## Which LinkedIn account

LinkedIn has no separate login for a company page. A page is run by **member accounts that hold an
admin role on it**. So "the page's credentials" is really someone's personal account, or a shared
one. Don't use a shared account: it breaks 2FA (SEC-11) and LinkedIn's terms, and nobody knows who
did what.

Do this instead:

1. **Create both apps from your own personal LinkedIn account.** You become the app admin.
2. **Associate each app with the Exposition page**
   (`https://www.linkedin.com/company/theexposition`) when you create it.
3. **A super admin of that page approves the association** (verification, step 2 below). If you get
   a super admin role on the page, you approve it yourself; otherwise send the link to whoever has
   it.
4. **Add Oshan as a second app admin** (app > Team members) so the apps don't depend on one person.

Members never see whose account created the app. The consent screen shows the app name and logo.

## 1. Create two apps

At [LinkedIn Developers > My apps](https://www.linkedin.com/developers/apps) > **Create app**, once
per environment (FR-AUTH-11):

| Field | Dev app | Prod app |
|---|---|---|
| App name | `Techhub (dev)` | `Techhub` |
| LinkedIn Page | Exposition | Exposition |
| Privacy policy URL | `https://techhub-dev.techhub-exposition.workers.dev/privacy` | `https://techhub.exposition.lk/privacy` |
| App logo | Techhub logo (square, at least 100 px) | same |

Accept the API terms.

## 2. Verify the page association

App > **Settings** > **Verify** > **Generate URL**. Send that URL to a super admin of the Exposition
page (or open it yourself if you are one) and approve. The URL expires, so generate a new one if it
lapses. The Settings tab then shows the app as verified. FR-AUTH-11 requires this for both apps.

## 3. Add the product

App > **Products** > **Sign In with LinkedIn using OpenID Connect** > **Request access**. It is
self-serve and is granted at once. Don't add any other product (Share on LinkedIn, Marketing APIs,
...): Techhub needs only sign-in, and extra products add scopes and review.

App > **Auth** > **OAuth 2.0 scopes** should then list exactly `openid`, `profile`, `email`.

## 4. Redirect URLs

App > **Auth** > **Authorized redirect URLs for your app**. These point at Supabase, not at
Techhub; Supabase then sends the user to `/auth/callback`.

| App | Redirect URLs |
|---|---|
| Dev | `https://iwyeyeupaaclvgndlhaw.supabase.co/auth/v1/callback` and, for `make db-start`, `http://127.0.0.1:54321/auth/v1/callback` |
| Prod | `https://<prod-ref>.supabase.co/auth/v1/callback` only (FR-AUTH-11 acceptance: exactly one) |

Copy the exact value from the Supabase dashboard (Authentication > Sign In / Providers >
LinkedIn (OIDC) > Callback URL) rather than typing it.

The Supabase-side allowlist (Auth > URL Configuration) is unchanged: it already lists the Techhub
URLs for Google, and providers share it.

## 5. Put the credentials into Supabase

App > **Auth** shows the **Client ID** and **Primary Client Secret**.

- **Dev project** (`techhub-dev`): Authentication > Sign In / Providers > **LinkedIn (OIDC)** >
  enable, paste the dev app's Client ID and secret, Save.
- **Prod project** (`techhub-prod`, lead or Oshan): same, with the prod app's values. Don't store
  the secret anywhere else; Infisical is not needed because Supabase holds it (FR-AUTH-11).
- **Local** (`make db-start`): put the dev app's values in `supabase/.env` (gitignored) as
  `SUPABASE_AUTH_EXTERNAL_LINKEDIN_OIDC_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_LINKEDIN_OIDC_SECRET`
  (see `.env.example`), then restart local Supabase. Hand the dev secret to developers in person,
  like the other dev values.

Use the **LinkedIn (OIDC)** provider, not the deprecated "LinkedIn" one.

## 6. Test on dev

On `https://techhub-dev.techhub-exposition.workers.dev`, in a private window:

1. **New account.** Log in > Continue with LinkedIn with an account that has never used Techhub.
   Expect: LinkedIn consent screen naming "Techhub (dev)", return to the page you started on via
   onboarding (FR-PRO-3), your LinkedIn name and photo on the profile.
2. **Identity linking (FR-AUTH-10).** Sign up with Google, log out, then log in with LinkedIn
   using the **same verified email**. Expect one account. Check in the dev SQL editor:
   ```sql
   select u.email, array_agg(i.provider) as providers
   from auth.users u join auth.identities i on i.user_id = u.id
   where u.email = '<that-email>' group by u.email;
   -- expect one row: {google,linkedin_oidc}
   ```
   Then a LinkedIn account with a **different** email: expect a second account.
3. **Logout (FR-AUTH-6).** Log out, open `/submit`: the login sheet appears.
4. **Avatar refresh (FR-AUTH-2).** LinkedIn photo URLs expire. A broken photo shows initials and
   comes back after the next LinkedIn sign-in. You can't force expiry; check that the
   `avatar_url` in `profiles` changes after a second sign-in some days later.
5. **Wrong-environment check (FR-AUTH-11).** Dev credentials must not work against prod: they
   can't, because the dev app doesn't list the prod callback. Confirm that by looking at the dev
   app's redirect list.

If login fails, look at Supabase > Logs > Auth:

| Error | Cause |
|---|---|
| `redirect_uri does not match` (on LinkedIn's page) | Callback URL in step 4 missing or mistyped |
| `invalid_client` / `unauthorized_client` | Client ID or secret wrong, or from the other app |
| `Unsupported provider: provider is not enabled` | Provider not enabled in that Supabase project |
| Lands on `/login?error=1` | Code exchange failed: check the Auth log for the reason |
| No email / `email_optional` error | The LinkedIn account has no confirmed email; that member must confirm one on LinkedIn |

## 7. Prod, at the first release

After `techhub.exposition.lk` and `/privacy` are live (`docs/runbooks/production-launch.md` C3):

1. Prod app: set the privacy policy URL, add the single prod callback (step 4), verify (step 2).
2. Prod Supabase: enable LinkedIn (OIDC) with the prod app's values (step 5).
3. Repeat test 1 and 2 on `https://techhub.exposition.lk` with a real account.
4. Check that only Google and LinkedIn (OIDC) are enabled in prod (FR-AUTH-1 acceptance).

## Privacy policy and consent

- `/privacy` already names LinkedIn as a sign-in provider and lists name, email and photo as the
  data received (`src/lib/messages/en.ts`). The OIDC scopes give nothing more (no headline,
  job or profile URL, SRS A-1b), so no text change is needed.
- LinkedIn's consent screen shows the app name, logo, and the scopes ("name, photo, email"). It
  links the privacy policy URL from step 1, so that URL must work before the prod app goes live.
- If you ever add a scope or product, update `/privacy` first (NFR-PRIV-4 review by the lead).

Sources: [Supabase: Sign in with LinkedIn](https://supabase.com/docs/guides/auth/social-sign-in/auth-linkedin),
[LinkedIn: Sign In with LinkedIn using OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2).
