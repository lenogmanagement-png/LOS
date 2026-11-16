# Brief: switch the CRM's Portal launch to the LOS OIDC flow

Superseded by the verified contract in `docs/crm-sso-contract.md`; send that one. Copy everything below the line into the Claude session in the **CRM Replit** (commit `08435d4`). Ask our user before publishing, running any database command, or touching production data.

---

## Why this change

The CRM built `POST /api/auth/portal/launch`, which expects the Portal to post a token. **LOS doesn't do that and isn't going to.** LOS is an OpenID Connect provider, and every connected system (ODOS, TMS2, HRMS, HSEMS, Project Hub, Ticketing, SOP) uses the same flow:

- authorization code + PKCE `S256`, `response_mode=query` only (discovery lists `response_modes_supported: ["query"]`, and `form_post` is refused);
- ES256 ID tokens, verified against the key set at `https://lenog-operating-system.replit.app/api/sso/jwks.json` (take it from discovery's `jwks_uri`);
- the code is exchanged server-to-server with the client secret, so no token ever travels through the browser.

A Portal-push POST would be a second, weaker protocol: tokens in the browser, replay and login-CSRF concerns, and new key handling. Reusing OIDC keeps one audited mechanism. **The user still sees no login screen:** clicking the card in LOS goes to the CRM's login-start route, LOS shows a spinner for well under a second while it issues a code from the existing LOS session, and the CRM callback lands the user on the dashboard.

Keep the CRM's existing session creation, account linking and role logic. Only the way the identity arrives changes. `POST /api/auth/portal/launch` can then stay disabled, or be removed.

## Blocker to fix first: the published CRM is down

On 2026-11-12, `GET https://lenog-crms.replit.app/api/ready` returned **503** with `code: CRM_DEVELOPMENT_DATABASE_FORBIDDEN`, `selectedSource: DATABASE_URL`, `selectedHost: helium`, and `db: /home/runner/workspace/crm.db`. The production deployment is reading a database the CRM itself classifies as the development one, and the guard is correctly refusing to start. Find out which database holds the real CRM records (the SQLite `crm.db` file, the workspace Postgres, or the Replit production database), back it up, and give the deployment the correct production binding. **Don't run seeds, resets or `db push` against it.** If the real data is in SQLite on an Autoscale deployment, it doesn't survive redeploys, so move it to Postgres with a reviewed, additive copy and verify the row counts.

## Provider settings

| Setting | Value |
|---|---|
| Issuer (published) | `https://lenog-operating-system.replit.app/api`: exact match, no trailing slash |
| Discovery | `<issuer>/.well-known/openid-configuration` |
| Flow | Authorization code + PKCE `S256`, `response_mode=query` |
| Client auth | `client_secret_basic` or `client_secret_post` |
| Scopes | `openid email profile`, plus `los:systems` if you want the Switch System menu |
| ID token | ES256, 10-minute life, `aud` = your client ID. Claims: `sub` (permanent LOS user ID), `email` (lowercase, `email_verified: true`), `name`, `nonce`. No roles. |
| Access | LOS refuses the code (`error=access_denied`) unless a superadmin has granted this user CRM access. Access is checked again at token and userinfo time. |

## What to build

1. `GET /api/auth/lenog/login`: create `state`, `nonce` and a PKCE verifier, store them server-side or in a short-lived signed `HttpOnly` cookie, and redirect to the discovered `authorization_endpoint`. Use `openid-client` v6 (or Authlib) with discovery. Don't hand-roll JWT verification.
2. `GET /api/auth/lenog/callback`: check `state`, exchange the code with the client secret, and let the library verify signature, `iss`, `aud`, `exp`, `nonce` and PKCE. Then call the **same** account-linking and session code that `/api/auth/portal/launch` uses today, and redirect to the dashboard.
3. Account policy, unchanged from what the CRM already implements:
   - Link by stored LOS `sub`, otherwise by lowercased email.
   - Never create a duplicate account. Never change an existing role.
   - A new user gets an active account with the lowest role. A pending account is approved. A rejected or disabled account stays blocked.
4. Sessions started through LOS end at most 1 day after sign-in. Cookies are `HttpOnly`, `Secure` and `SameSite=Lax`.
5. `error=access_denied` shows "Ask your LOS superadmin for CRM access" with a link to `SSO_PORTAL_URL`. A bad state or an expired code shows "Sign-in expired, try again from LOS". Never loop back into login automatically.
6. Any CRM page without a session redirects to `/api/auth/lenog/login`, so direct links go through LOS and its access check.
7. Secrets: `SSO_ISSUER`, `SSO_CLIENT_ID`, `SSO_CLIENT_SECRET` (a Replit Secret, never in chat), `SSO_REDIRECT_URI=https://lenog-crms.replit.app/api/auth/lenog/callback`, `SSO_PORTAL_URL=https://lenog-operating-system.replit.app/app`.
8. Never log the code, ID token or client secret.
9. UI: add a "Back to LOS Portal" link and, with `los:systems`, a Switch System menu built from userinfo `authorized_systems`. See LOS `docs/handoff-ticketing-switch-system.md`.

## Registration our user does in published LOS: Superadmin Portal → Systems → Add

- Name: **`LENOG CRM`**, exactly. The Portal opens cards with this name straight into the system (no expand step), and it matches the name character for character.
- Description: `Centralized management of customer relationships, business opportunities, quotations, proposals, and sales tracking.`
- Details: `Category: Sales & Marketing`
- Login-start address: `https://lenog-crms.replit.app/api/auth/lenog/login`
- Redirect address: `https://lenog-crms.replit.app/api/auth/lenog/callback`, plus the CRM's dev callback only while testing
- Preview screenshot of the dashboard
- Copy the Client ID and secret (shown once) into the CRM's Secrets.
- **Access:** tick pilot users only. Nobody gets access automatically.

## Tests to show before handing back

- Unit tests: tokens with the wrong `iss`, wrong `aud`, a bad signature, an expired `exp`, a bad `nonce` or a mismatched state are rejected. Linking by email doesn't duplicate an account. An existing admin keeps their role. A disabled account is blocked. The session ends after 1 day. `access_denied` shows the denial page.
- Real browser, against published LOS:
  - A pilot user clicks LENOG CRM and lands on the dashboard with no login form.
  - A user without access gets the denial page.
  - A direct CRM URL without a session goes through LOS.
  - There's no redirect loop.
- `/api/ready` returns 200 in production, and the CRM's main tables have the same row counts as before.
