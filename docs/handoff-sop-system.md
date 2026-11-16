# Brief: connecting the SOP Creation & Development System to LOS single sign-on

Copy everything below the line into the Claude session in the SOP Replit. Ask our user before publishing or touching production data.

---

The LENOG LOS Portal (https://lenog-operating-system.replit.app) is an **OpenID Connect provider**. Six systems already sign staff in through it (ODOS, TMS2, HRMS, HSEMS, Project Hub, Improvement Ticketing). The SOP system should become another client in the same way. LOS needs no code changes. Our user registers this system in the LOS Superadmin Portal, and this Replit builds a standard OIDC client.

The full provider contract is in LOS `docs/sso-integration.md`. The key points are repeated here.

## How the launch works

1. A signed-in LOS user clicks **Open System** on the "SOP Creation & Development" card (or picks it in Switch System).
2. The browser goes to this system's **login-start address**, for example `https://<sop-domain>/api/auth/lenog/login`.
3. That route builds an authorization request (state, nonce, PKCE S256) and redirects to `<issuer>/oidc/authorize`.
4. LOS sees the user's existing LOS session and redirects straight back with a single-use code that expires in 60 seconds. There's no login form and no consent screen.
5. The **callback** (`https://<sop-domain>/api/auth/lenog/callback`) exchanges the code server-to-server using the client secret. It then verifies the ES256 ID token and starts this system's own session.

No password, token or secret ever appears in a URL. Only the short-lived code and state do, as OIDC requires. The user's LOS session is untouched, so going back to LOS doesn't ask them to sign in again.

## Provider settings

| Setting | Value |
|---|---|
| Issuer (published) | `https://lenog-operating-system.replit.app/api`: exact match, no trailing slash |
| Discovery | `<issuer>/.well-known/openid-configuration` |
| Flow | Authorization code + PKCE `S256`, `response_mode=query` |
| Client auth | `client_secret_basic` or `client_secret_post` |
| Scopes | `openid email profile` (optionally `los:systems` for the Switch System catalog) |
| ID token | ES256, 10-minute life. Claims: `sub` (permanent LOS user ID), `email` (lowercase, `email_verified: true`), `name` |

## What to build

1. Use a maintained OIDC library with discovery (Node: `openid-client` v6; Python: Authlib). Let it verify signature, `iss`, `aud`, `exp`, `nonce`, state and PKCE.
2. Add the routes `GET /api/auth/lenog/login` and `GET /api/auth/lenog/callback`. The paths are a suggestion; whatever you choose must be given to LOS character for character.
3. Add these Secrets/env vars:
   - `SSO_ISSUER`
   - `SSO_CLIENT_ID`
   - `SSO_CLIENT_SECRET` (from our user, entered as a Replit Secret and never pasted into chat)
   - `SSO_REDIRECT_URI`
   - `SSO_PORTAL_URL=https://lenog-operating-system.replit.app/app`, for a "Back to LOS" link
4. Account linking: find the local user by stored LOS `sub`, otherwise by lowercased email, then store `sub`. **Never create a second account for an email that already exists.**
5. Account policy, as decided by the owner on 2026-09-14 for every connected system:
   - LOS's access grant is the approval. Someone with no local account gets an **active** account with the **lowest role**.
   - A pending account is approved on sign-in through LOS.
   - Accounts this system has rejected or disabled stay blocked.
   - Roles never come from the token. Anything higher is set by an admin in this system.
6. Sessions started through LOS expire **at most 1 day after sign-in**, not extended by activity.
7. Handle `error=access_denied` (the user has no SOP access in LOS) with a clear "Ask your LOS superadmin for access" page.
8. Never log the ID token, authorization code or client secret.

## What our user does in LOS (published), Superadmin Portal → Systems

1. **Add** the system:
   - Name: `SOP Creation & Development`
   - Login-start address: `https://<sop-published-domain>/api/auth/lenog/login`
   - Redirect address: `https://<sop-published-domain>/api/auth/lenog/callback`
   - Optional dev callback for testing, removed afterwards
   - Optionally add a description, details, modules and a preview image
2. Copy the **Client ID** and **Client secret**. The secret is shown once. Put both in this Replit's Secrets.
3. Click **Access** and tick the staff who may use SOP. Users without access see the card with **Request Access**.

The card then appears on every user's LOS home page in the same style as the other systems.

## Check before handing back

- Tests for: new user is created active with the lowest role; an existing email is linked rather than duplicated; a pending account is approved; a disabled account stays blocked; the 1-day expiry.
- Live round trip: a user with access clicks Open System in LOS and lands in SOP signed in. A user without access gets the access-denied page. Going back to LOS needs no sign-in.
