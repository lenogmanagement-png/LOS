# Switch System: safe pilot deployment

## Go/no-go

**NO-GO for immediate publication from the evidence available here.** The build
passes tests and contains all required routes, but the published URL, existing
live issuer/auth/database bindings, and production routing are still unverified.
Ticketing registration also remains unverified for subsequent pilot testing.
No deployment or production settings change was performed.

**Conditional GO for an API/pilot-only publication** after the production checks
below are verified and the owner approves deployment. Keep regular users disabled
until real Ticketing integration succeeds. **NO-GO for general rollout** until
live integration and existing-authentication smoke tests pass.

Ticketing reports 26 passing integration/authentication tests and a live Portal
404/missing scope. The exact live URL is unavailable here. A new navigation API
responds with JSON 401 when anonymous or 403 when excluded from rollout, not 404.
Check release version, hostname, `/api` prefix, and routing before changing auth.
The supported scope is literally **`los:systems`**, not `los`.

## Server-only release gate

| Backend configuration | Effect |
| --- | --- |
| `LOS_SWITCH_SYSTEM_ENABLED=false` or unset | Regular users stay disabled. Existing superadmins and explicit pilot accounts can test, subject to existing system grants. |
| `LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS` unset/empty | No extra pilots. Existing superadmins remain eligible but receive no implicit system grants. |
| `LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS=<comma-separated exact existing account IDs>` | Those registered accounts can test without changing roles or grants. Pilot IDs are never exposed to the browser. |
| `LOS_SWITCH_SYSTEM_ENABLED=true` | Feature availability for all registered accounts. Destination grants still apply. Enable only after successful live validation and approval for general rollout. |

Only literal `true` enables general rollout; `1`, `TRUE`, or surrounding
whitespace leave it in pilot mode. No `VITE_` flag is required or trusted.

Recommended first release settings, **not applied by this task**:

```text
LOS_SWITCH_SYSTEM_ENABLED=false
LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS=
```

An existing superadmin with existing Ticketing/target grants can test without
adding pilots. If needed, select an already authorized test account by its exact
production Portal ID. Do not use a development Clerk ID or grant access to make
tests pass. Configuration must reach the published backend process; environment
changes may require restarting/redeploying through the existing workflow.

The gate is additional release availability, never a replacement for Clerk
authentication, account membership, system grants, or local module permissions.
It creates no database fields or records. Frontend decisions come from authenticated
`/api/navigation/status`; the backend separately enforces every new API action.

## Behavior while regular users are disabled

| Surface | Pilot-release behavior |
| --- | --- |
| `/api/.well-known/openid-configuration` | Always advertises `los:systems` and preserves existing OIDC metadata. |
| `/api/navigation/status` | Existing session/account checks; JSON `{enabled:false}` for excluded users, true for eligible users; `no-store`. |
| `/api/navigation/systems` | Mounted API: anonymous 401, unregistered 403, excluded account 403 with `code: switch_system_disabled`. Eligible users get current granted safe destinations. |
| `/api/navigation/systems/:id/launch` | Same account/release checks plus a fresh destination grant and registry URL lookup. Direct API calls cannot bypass the gate. |
| `/api/oidc/userinfo` with `los:systems` | Token and source-grant checks still run. Eligible users get catalog claims. Excluded users retain the existing identity response with optional navigation fields omitted; sign-in succeeds. |
| `/switch-system`, `/switch-system/:id` | Frontend routes exist. Excluded users see “System switching is not available yet.” No destination request or redirect occurs. |
| Portal menu | Hidden for excluded users and while availability is unknown or unavailable. |
| Existing homepage/cards, `/api/systems`, access requests, legacy OIDC clients | Existing behavior is preserved; the gate does not affect them. |

Availability is checked on each new navigation/userinfo request, including for
already-issued tokens. Browser status can be stale until refreshed, but the
backend continues to deny excluded users. The flag does not revoke module sessions,
add roles to ID tokens, or disable ordinary LOS sign-in.

Ticketing must keep its own regular-user Switch System UI disabled during pilot
testing and tolerate missing optional catalog claims. Hide switching rather than
inventing destinations or repeatedly redirecting regular users. Scope, route names,
and the eligible-user catalog structure from the handover remain unchanged.

## Build and test evidence

Commands passed in this workspace:

```sh
pnpm run test:switch-system-release
PORT=5000 BASE_PATH=/ pnpm run build
pnpm run verify:switch-system-build
```

**40 automated checks passed:** 14 navigation/gate tests, 11 actual-app OIDC tests,
12 Chromium fixture scenarios, and 3 proxy security regressions. Full workspace
typecheck/build passed, with nonfatal source-map/bundle-size warnings.

The compiled backend `artifacts/api-server/dist/index.mjs` contains the `/api`
mount, scope, status/catalog/launch routes, userinfo extension, and server gate.
The frontend `artifacts/lenog/dist/public/index.html` references built assets
containing the switch routes, runtime status client, and disabled state. No test
auth/database fixtures are bundled into the production backend; server-only
rollout settings are absent from frontend JavaScript.

The artifact audit reads files only. It does not start the server or operator
provisioning. Tests use isolated Clerk/database fixtures and ephemeral signing
material. They do not certify live Clerk/cookies, callback handling, or routing.

## Production checks for publication and pilot testing

Current evidence establishes development only: a `.sisko.replit.dev` hostname,
test-mode Clerk keys, and one workspace registry entry, ODOS ID 3. No credential
values were displayed. Current bootstrap variables are unset; production values
are unverified. No published URL is available in the environment or manifest.

Verify these in the **existing production deployment**. Items 1, 2, 5, and 6
are the minimum for API-only publication; items 3 and 4 must be checked before
authenticated Ticketing pilot testing. A missing Ticketing ID does not itself
require a registry edit or prevent a gated backend release.

1. Canonical published Portal URL/API origin and exact existing OIDC issuer.
   Compare live discovery with Ticketing configuration. Preserve issuer equality;
   never publish the development URL as issuer or guess a replacement.
2. Existing production database and Clerk bindings. Keep them unchanged. Do not
   copy development secrets/users/data. Verify no leftover operator bootstrap
   configuration will perform provisioning during startup.
3. Published Ticketing registration: numeric ID, existing client ID, login-start
   URL, and exact callback allowlist. Reuse the existing client secret in place,
   without exposing or rotating it. The switch page is not a callback URI.
4. Pilot actor's production Portal identity and existing source/target grants.
   Pilot availability does not cure missing registrations/grants or disabled
   local Ticketing accounts. Report mismatches instead of editing production.
5. Router behavior: frontend deep links serve the rebuilt React app; `/api/*`
   reaches Express, including the existing Clerk proxy. Express itself does not
   serve SPA static files. Preserve working hosting; do not turn API calls into
   HTML responses through a frontend fallback.
6. Release snapshot contains every current feature file, including untracked
   files. Publishing the old commit again will not expose the new APIs.

The six production manifest fields remain unresolved: `portalUrl`, `oidcIssuer`,
`ticketingRegistryId`, `ticketingOidcClientId`, `ticketingLoginStartUrl`, and
`ticketingRedirectUri`. Obtain them from published connection details, Ticketing's
existing configuration, and the read-only registry query in the handover. The
preflight deliberately stops before HTTP calls until these values are verified.

This feature needs **no migration, schema push, import, registry rewrite, grant
change, or secret rotation**. No production configuration was applied here.

## Staged publication and rollback

1. Verify the publication prerequisites above and identify the previous working application
   release for rollback. Preserve all database/authentication settings.
2. Prepare one coherent frontend/backend release with pilot settings. Present the
   concrete release for owner approval. **Do not publish without approval.**
3. After approved publication, check discovery advertises `los:systems`; anonymous
   status/catalog calls return JSON 401; deep links serve updated frontend assets.
   Refresh discovery caches or allow for the existing five-minute metadata cache.
   A 404/HTML API response remains a routing/version issue; do not weaken auth.
4. Verify a regular nonpilot user has no menu and cannot switch through a URL/API,
   while normal sign-in and homepage/system access still work. Verify status true
   for an already eligible tester and current source/target grants.
5. Ticketing obtains a newly scoped token and calls userinfo from its backend.
   Verify subject binding, Ticketing numeric ID, destinations, exact callback,
   and Ticketing → target → Ticketing in a real browser. Test expiry, denial,
   identity mismatch, and existing authentication/local permission behavior.
6. Only after success and approval for general rollout, set the published backend's
   `LOS_SWITCH_SYSTEM_ENABLED=true` and enable Ticketing's regular-user UI.

If integration fails, keep the flag false and remove optional pilot IDs; superadmins
remain eligible for diagnostics under the same grants. If existing functions or
login regress, roll back the application release while preserving the database,
issuer, Clerk bindings, signing keys, client registrations, and grants. No data
migration needs reversal. Never fix failures by granting privileges or replacing
production records.
