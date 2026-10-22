# Ticketing System Development Preview authentication

Inspected 2026-10-16. This is a development-only handoff. No deployment,
production settings, client registration, account, or grant was changed. No
automated test suite was rerun.

## Existing environment and live evidence

The existing LOS Portal workspace already serves a development environment.
Creating another environment is unnecessary for the immediate registration.

| Field | Verified value |
| --- | --- |
| Portal URL | `https://340ad219-fafd-4e42-a4cc-a78e35476277-00-3n1wjiwwyxbye.sisko.replit.dev` |
| Issuer | `https://340ad219-fafd-4e42-a4cc-a78e35476277-00-3n1wjiwwyxbye.sisko.replit.dev/api` |
| Discovery | `https://340ad219-fafd-4e42-a4cc-a78e35476277-00-3n1wjiwwyxbye.sisko.replit.dev/api/.well-known/openid-configuration` |
| Superadmin page | `https://340ad219-fafd-4e42-a4cc-a78e35476277-00-3n1wjiwwyxbye.sisko.replit.dev/admin` |

Direct HTTPS requests returned 200 for discovery, the Portal root, `/authorize`,
and `/api/sso/jwks.json`. Discovery's `issuer` exactly matches the value above.
JWKS returned an ES256 EC public key without a private key component. Unauthenticated
`GET /api/admin/systems` returned 401, as expected.

The running API uses `NODE_ENV=development`. `OIDC_ISSUER` is unset, so the
issuer comes from the first `REPLIT_DOMAINS` entry. The supplied Clerk backend
and frontend bindings are test keys. A read-only database transaction found one
active Superadmin, one existing signing key, and only the ODOS client registration.
A Clerk GET confirmed that Superadmin's ID exists in this development instance
and is neither banned nor locked. No browser login or end-to-end Ticketing
authentication is claimed by these checks.

`replit.md` documents separate workspace and published databases and separate
Clerk environments. Production bindings were not available for an independent
comparison. There is no separate staging deployment identified in the available
files/settings; this inspection cannot inventory other Replit apps in the owner's
account. The verified development environment is sufficient for this task.

## Missing Ticketing inputs

The Ticketing source and prepared development registration details are not mounted
in this workspace. `docs/ticketing-switch-system-config.json` has null Ticketing
development registry ID, client ID, login-start URL, and redirect URI. Its existing
callback is explicitly ODOS's and must not be substituted.

Before submitting Add System, obtain the prepared **nonsecret** Ticketing details:

- Exact Development Preview login-start URL.
- Every exact Development Preview callback URL, preserving path, case, query,
  and trailing slash. No wildcards or guessed URLs.
- Existing Ticketing configuration variable names and how they are scoped to
  Preview versus published runtime.

The owner's supplied preparation must be used verbatim. These values are pending;
this document deliberately does not fabricate replacements.

## Manual registration in the existing development Portal

1. Run the existing LOS Replit Project workflow and keep the Preview running
   during development sign-ins. Open the Portal URL above in a top-level browser
   tab and sign in with the existing development Superadmin account. The published
   account/password is not evidence of a development identity.
2. Open **Superadmin → Systems**. Check **Connection Details** against the issuer
   and discovery above before adding anything.
3. In **Add System**, use the prepared development name, or
   **Ticketing System Development Preview** if no name was prepared. Set
   **Login-start address** to the prepared Preview login-start URL and
   **Redirect addresses** to the prepared exact callback URLs, one per line.
   The form accepts 1–10 HTTPS callback URLs. Leave optional descriptions/modules
   empty unless the preparation supplies them. Click **Add**.
4. Copy the newly generated `sys_...` Client ID and the once-shown client secret
   directly into Ticketing's development configuration/Replit Secrets. Store the
   secret only in its backend secret setting, never in chat, a document, a
   frontend `VITE_` variable, or source control. Record the new numeric registry
   ID separately if Ticketing's existing configuration needs it.
5. On this new development system, click **Access** and grant only the intended
   development users. Superadmin status alone does not grant target-system access.
   Create additional test users through development Superadmin account management
   when needed; grant the same development system to them. Do not import staff
   data or production identities for testing.
6. In Ticketing's Preview configuration, set the existing issuer setting to the
   verified `/api` issuer, the existing Portal-origin setting (if used) to the root
   Portal URL, and the existing callback setting to the exact registered callback
   used by that Preview. Set its client settings to the new development credentials.
   Keep the already prepared OIDC scopes and security checks.
7. Restart **Ticketing's development workflow** so it loads the new settings.
   Confirm the effective Preview configuration uses the development issuer and
   new client ID without printing the secret. Keep these values out of published
   runtime settings. Do not republish either production app for this setup.
8. Complete one manual sign-in from Ticketing's real Preview login-start URL with
   a granted development user. Confirm the browser returns to the exact prepared
   callback and Ticketing establishes the intended local test-user session. Existing
   state, nonce, S256 PKCE, issuer/audience/signature validation, and local account
   restrictions remain required. This is the remaining live acceptance check;
   do not rerun the 68 completed tests or repeat Switch System development.

If the existing development Superadmin cannot sign in, use the existing account
recovery process. Startup does not bootstrap administrators, and adding
`BOOTSTRAP_SUPERADMIN_*` secrets or republishing is not a provisioning method.

## Replit settings

The LOS settings below are already present and need no production changes.

| Setting | Development requirement |
| --- | --- |
| `DATABASE_URL` | Existing LOS workspace PostgreSQL database; keep separate from published data. Ticketing also needs its own development/test database binding. |
| `CLERK_SECRET_KEY` | Existing LOS `sk_test_...` development instance key, server only. |
| `CLERK_PUBLISHABLE_KEY` | Existing LOS `pk_test_...` key matching that instance. |
| `VITE_CLERK_PUBLISHABLE_KEY` | Frontend publishable key for the same development instance. |
| `OIDC_ISSUER` | Currently unset; the running default already produces the verified issuer. No change required. Any future explicit development override must exactly match reachable discovery. |
| API runtime | Existing artifact routes `/api` to port `8080`; run `pnpm --filter @workspace/api-server run dev`, with `NODE_ENV=development`. |
| Frontend runtime | Existing artifact routes `/` to port `18959`; run `pnpm --filter @workspace/lenog run dev`, with `PORT=18959`, `BASE_PATH=/`. |
| Clerk proxy | Keep development configuration as-is; do not introduce the production `/api/__clerk` proxy into the test-instance flow. |
| Ticketing issuer, client ID, secret, callback | Use its existing prepared variable names, scoped only to development. Exact variable names are pending Ticketing source/preparation. |
| Ticketing Portal URL, if consumed | Use the verified root Portal URL above in its existing development setting. |

Keep current feature flags unchanged. No CORS expansion or authentication bypass
is needed: LOS authorization uses top-level browser redirects and the client
backend exchanges codes. If Replit's own Preview access gate interrupts a browser
redirect or backend discovery request, resolve access for authorized testers in
Replit; do not disable LOS authentication or alter production access settings.

Before any later production publish, review its environment selection separately
so a development secret cannot become a published runtime value.

## Optional future isolated staging copy

This is unnecessary for the current working development issuer. If a longer-lived
staging environment is later required, make a separate Replit app from the existing
LOS source, provision a new empty PostgreSQL database and a separate development
Clerk instance, and apply the schema only to that new database. The existing dev-only
schema command is `pnpm --filter @workspace/db run push`; inspect and bind the new
empty database before using it. Do not copy production rows, client registrations,
secrets, or `sso_keys`. The provider generates fresh keys in the new database.

An authorized operator must provision the initial staging administrator using
`runSuperadminSetup` in `artifacts/api-server/src/lib/superadmin-setup.ts`, with
securely supplied chosen identity details and the new environment bindings; this
is not a public route or server-startup action. Create test users and grants there.
Use the actual Replit-assigned HTTPS origin, verify its discovery document, then
create another separate client using Ticketing's exact prepared callbacks.
No staging URL is assigned or invented here. A new hosted deployment and any
associated publishing should be reviewed and approved before proceeding.
