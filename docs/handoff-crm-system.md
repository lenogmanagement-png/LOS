# Brief: connecting the CRM Management System to LOS single sign-on

Copy everything below the line into the Claude session in the **CRM Replit**. Ask our user before publishing, running any database command, or touching production data.

---

The LENOG LOS Portal (https://lenog-operating-system.replit.app) is an **OpenID Connect provider**. ODOS, TMS2, HRMS, HSEMS, Project Hub, Improvement Ticketing and SOP already sign staff in through it. The CRM Management System should join them the same way. **LOS needs no code changes.** Our user registers the CRM in the LOS Superadmin Portal, and this Replit adds a standard OIDC client next to its existing login. The CRM keeps its own backend, database, users, roles and business logic.

The full provider contract is in LOS `docs/sso-integration.md`. The key points are repeated here.

## 0. Inspect first, and report back before changing anything

Report these to our user:

1. The **published** deployment URL (Deployments tab), not the `*.replit.dev` dev URL, and the deployment type. If it's Autoscale and the database is SQLite or a file on disk, data is lost on redeploy. Flag this before doing anything else.
2. Which database production uses, and whether the workspace `DATABASE_URL` is the dev database or the production one. Replit gives published apps a separate production database, so don't assume.
3. The current authentication: library, users table, role and status columns, and how sessions and cookies work.
4. Row counts for the main tables (customers, opportunities, quotations, proposals, users), taken read-only, so they can be compared afterwards.

## 1. How the launch works

1. A signed-in LOS user clicks **Open System** on the "CRM Management System" card (or picks it in Switch System).
2. The browser goes to the CRM's **login-start address**, for example `https://<crm-domain>/api/auth/lenog/login`.
3. That route builds an authorization request (state, nonce, PKCE S256) and redirects to `<issuer>/oidc/authorize`.
4. LOS sees the user's existing LOS session and redirects straight back with a single-use code that expires in 60 seconds. There's no login form and no consent screen. A user without CRM access in LOS gets `error=access_denied`.
5. The **callback** (`https://<crm-domain>/api/auth/lenog/callback`) exchanges the code server-to-server using the client secret, verifies the ES256 ID token, and starts the CRM's own session.

No password, token or secret ever appears in a URL. Only the short-lived code and state do, as OIDC requires.

## 2. Provider settings

| Setting | Value |
|---|---|
| Issuer (published) | `https://lenog-operating-system.replit.app/api`: exact match, no trailing slash |
| Discovery | `<issuer>/.well-known/openid-configuration` |
| Flow | Authorization code + PKCE `S256`, `response_mode=query` |
| Client auth | `client_secret_basic` or `client_secret_post` |
| Scopes | `openid email profile` (optionally `los:systems` for the Switch System catalog) |
| ID token | ES256, 10-minute life. Claims: `sub` (permanent LOS user ID), `email` (lowercase, `email_verified: true`), `name`. No roles. |

## 3. What to build

1. Use a maintained OIDC library with discovery (Node: `openid-client` v6; Python: Authlib). Let it verify signature, `iss`, `aud`, `exp`, `nonce`, state and PKCE. Don't hand-roll JWT checks.
2. Add `GET /api/auth/lenog/login` and `GET /api/auth/lenog/callback`. The paths are a suggestion; whatever you choose must be given to LOS character for character.
3. Secrets and env vars:
   - `SSO_ISSUER`
   - `SSO_CLIENT_ID`
   - `SSO_CLIENT_SECRET` (our user enters it as a Replit Secret; never paste it into chat)
   - `SSO_REDIRECT_URI` (the published callback in production, never a `*.replit.dev` URL)
   - `SSO_PORTAL_URL=https://lenog-operating-system.replit.app/app`
4. **Account linking, which must not change existing data:** find the local user by stored LOS `sub`, otherwise by lowercased email, then store `sub`. The only schema change should be one nullable, unique `lenog_sub` column (or a separate `sso_identities` table), added with an additive migration. **Never create a second account for an email that already exists. Never change an existing user's role.**
5. Account policy, as decided by the owner on 2026-09-14 for every connected system:
   - LOS's access grant is the approval. Someone with no local account gets an **active** account with the **lowest role**.
   - A pending account is approved on sign-in through LOS.
   - Accounts the CRM has rejected or disabled stay blocked.
   - Roles never come from the token. CRM admins keep managing roles in the CRM.
6. Sessions started through LOS expire **at most 1 day after sign-in**, not extended by activity. Cookies: `HttpOnly`, `Secure`, `SameSite=Lax` (Lax is needed so the cookie survives the redirect back from LOS).
7. Handle `error=access_denied` with a clear "Ask your LOS superadmin for CRM access" page that links to `SSO_PORTAL_URL`. Handle state/nonce mismatch and expired codes with a "Sign-in expired, try again from LOS" page. Never loop back into the login route automatically.
8. **Direct-link enforcement:** a visitor to any CRM page without a CRM session goes to `/api/auth/lenog/login`, which sends them through LOS. Keep the existing password login only if our user wants it as a fallback, and ask them.
9. Never log the ID token, authorization code or client secret.

## 4. UI alignment (look and navigation only)

Match the LOS Portal. Don't change calculations, records, workflows or the schema.

- Font: **Inter** 400/500/600/700 from Google Fonts.
- Primary (corporate green): `hsl(165 80% 25%)`, text on it white. Background `hsl(210 20% 98%)`, text `hsl(222 47% 11%)`, borders `hsl(214 32% 91%)`, cards white.
- Radius `0.75rem` for cards, slightly smaller for buttons and inputs. Soft shadows.
- Sidebar and header in the same style as the other LENOG systems, with "CRM Management System" branding and the signed-in user's name and email.
- A **Back to LOS Portal** link (to `SSO_PORTAL_URL`) and, if the `los:systems` scope is used, a **Switch System** menu built from `authorized_systems` in userinfo. Example: LOS `docs/handoff-ticketing-switch-system.md`.
- Check at phone width.

## 5. Data preservation (mandatory)

- Back up the production database before any migration, using a Replit checkpoint or `pg_dump` to a file kept outside the deployment. Confirm the backup restores.
- Only additive migrations. No `drop`, no `truncate`, no `db push --force`, no seed or reset scripts against production.
- After deployment, re-run the read-only row counts from step 0 and spot-check a few representative records.

## 6. What our user does in published LOS: Superadmin Portal → Systems

1. **Add** the system:
   - Name: `CRM Management System`
   - Description: `Centralized management of customer relationships, business opportunities, quotations, proposals, and sales tracking.`
   - Details: `Abbreviation: CRM · Category: Sales & Marketing / Business Development`
   - Login-start address: `https://<crm-published-domain>/api/auth/lenog/login`
   - Redirect address: `https://<crm-published-domain>/api/auth/lenog/callback`
   - Optional dev callback for testing, removed afterwards
   - Upload a preview screenshot of the CRM dashboard
2. Copy the **Client ID** and **Client secret** (shown once) into the CRM's Secrets.
3. Click **Access** and tick the staff who may use the CRM. Everyone else sees the card with **Request Access**.

The card, pin/unpin, system counts and Switch System entry come from the LOS registry automatically, with no duplicate cards.

## 7. Check before handing back

Show pass/fail evidence for each:

- Unit tests: a new user is created active with the lowest role; an existing email is linked, not duplicated; an existing admin keeps their role; a pending account is approved; a disabled account stays blocked; the session expires after 1 day; a token with the wrong `iss`, `aud` or signature, or an expired one, is rejected; state mismatch is rejected.
- Live round trip: a user with access clicks Open System in LOS and lands on the CRM dashboard signed in. A user without access gets the access-denied page. A direct CRM URL without a session goes through LOS. Going back to LOS needs no sign-in. No redirect loop.
- Existing CRM functions: dashboard, customer list, quotation/proposal tracking, create and edit forms all work. Row counts match step 0.
