# LOS Switch System: Ticketing release readiness

See [safe pilot deployment](switch-system-pilot-deployment.md) for the current
server gate and recommendation: regular users are disabled by default, while
scope/API can be published for existing superadmins and selected pilots. Every
existing system grant remains mandatory.

Inspection and validation date: **2026-10-13**.

**The current Portal implementation supports the established Ticketing contract
and builds successfully. Published deployment and configuration are not verified.
No publication was performed or approved in this session.**

The reported Ticketing results (61 release tests, 9 integration tests, and 17
authentication regression tests) are accepted as the owner's report; Ticketing's
repository and those tests are not available in this workspace.

## Implementation audit

No missing Portal scope/API implementation was found relative to
`switch-system-integration.md` and the transferred Ticketing handover. The required
changes are already in the working tree and must be included in the Portal release.
Some feature files are currently untracked; a release based on the previous
published commit alone will not contain them.

| Required behavior | Verified source and test evidence |
| --- | --- |
| Public discovery advertises `los:systems` | `artifacts/api-server/src/lib/oidc-scopes.ts` and `src/lib/sso.ts`; actual discovery HTTP response tested. |
| Requested scope survives authorization/code exchange | `src/routes/oidc.ts` uses `supportedOidcScope`, stores scope on the code, and passes it to token issuance; real code/token flow tested. |
| Backend userinfo delivers the catalog | `src/lib/oidc-userinfo.ts` is mounted at `/api/oidc/userinfo`; issued access token retrieves `authorized_systems` and `current_system_id` in the release test. |
| Catalog shows only current per-user grants | `src/lib/system-navigation-query.ts` joins `systems` to `system_access`; source grant is also checked by userinfo. No role bypass. |
| Central Portal APIs enforce account authentication | `/api/navigation/systems` and `/api/navigation/systems/:id/launch` are mounted in the actual Express app and use the existing `requireAccount`. OIDC tokens alone do not authenticate these routes. |
| Existing clients remain compatible | Real `openid email profile` code exchange with `client_secret_basic` returns the previous identity-only userinfo response. `client_secret_post` is exercised by opt-in tests. |
| Authentication/callback security holds | Unregistered clients and non-exact callbacks do not redirect; state/nonce/PKCE, no-login/prompt-none errors, cross-site write protection, source revocation, expired codes, and single-use/concurrent redemption tested. |
| Token lifetimes/audiences are preserved | Codes retain a sixty-second deadline; issued ID/access tokens have a 600-second lifetime. ID token audience is the client; access token audience is userinfo. ID tokens are rejected as userinfo bearer tokens. |
| Browser switch routes exist | React `/switch-system` and `/switch-system/:id` pages and dropdown pass fixture Chromium tests. They require frontend delivery; there is no backend `/api/switch-system` route. |

The Portal does not implement Ticketing's local `/api/los/systems` proxy. That
endpoint belongs in Ticketing, as specified in the handover. No new Portal alias,
shared module cookie, broader CORS policy, refresh-token grant, client registration,
or permission change is required to resolve the missing published scope.

## New verification added in this inspection

`artifacts/api-server/scripts/test-oidc-release.ts` exercises the actual Portal
Express app, mounted routes, account/access middleware, Drizzle-generated SQL,
authorization code issuance, token signing, and userinfo token verification.

Clerk identity and database transport are test fixtures. The SQL fixture in
`scripts/fixtures/oidc-memory-database.ts` has no socket or connection string;
unknown statements fail. Signing keys, secrets, codes, accounts, registrations,
grants, and tracking records exist only in memory. The test deletes its process's
database environment variable so a missed module mock cannot connect to the real
database. It does not start `src/index.ts` or run operator provisioning.

The release gate changes only availability of new switching surfaces and optional
navigation claims. Existing authentication, homepage APIs, grants, and records
are preserved. No production settings or real records were changed by tests.

## Results

| Check | Result |
| --- | --- |
| Navigation security/API/gate suite | **14 passed** |
| Actual-app OIDC release suite | **11 passed** |
| Chromium UI fixture scenarios | **12 passed** |
| Existing proxy-address security regression suite | **3 passed** |
| Total automated checks above | **40 passed** |
| Full workspace typecheck and build | **Passed** |
| Production artifact audit | **Passed** |
| Diff whitespace check | **Passed** |
| Production configuration preflight | **Stopped as designed:** all six live fields are unresolved. No live HTTP requests were made. |

Reproduce from the Portal workspace:

```sh
pnpm run test:switch-system-release
PORT=5000 BASE_PATH=/ pnpm run build
pnpm run verify:switch-system-build
git diff --check
```

The OIDC release suite uses Node 24's experimental test-module mocking feature;
its warning is confined to the test command. Build output includes nonfatal
source-map and bundle-size warnings. Fixture checks do not establish live Clerk,
Ticketing callback behavior, browser cookie continuity, or published routing.

## Published configuration: unresolved values

The available environment provides only the development hostname:

```text
https://340ad219-fafd-4e42-a4cc-a78e35476277-00-3n1wjiwwyxbye.sisko.replit.dev
```

The workspace database still has only **ODOS**, numeric ID **3**, pointing to
development URLs. It does not contain a Ticketing entry and cannot establish the
published registry. ODOS's relationship to OPS remains unverified. Do not reuse
ID 3, its client configuration, or development URLs for Ticketing production.

No connected Replit account is available through the inspected integration tools,
and no published URL is present in source, the manifest, or the current environment.
Thus the following cannot be confirmed here:

| Live value | Required verification before publication/live integration |
| --- | --- |
| Published Portal application URL | Obtain the existing canonical published/custom-domain URL from the Portal's deployment owner. It must serve the root frontend and both switch deep links. Set/reuse Ticketing's nonsecret `LOS_PORTAL_URL` from that verified value. |
| Exact published OIDC issuer | Read existing Ticketing configuration and published Portal connection details/discovery. Preserve character-for-character equality. Do not change the issuer or its environment binding based on a guessed URL. |
| Ticketing numeric registry ID | Read the published `systems` entry by Ticketing's existing exact client ID. It is the number used in switch URLs and should equal successful opt-in userinfo `current_system_id`. |
| Existing Ticketing client ID | Compare Ticketing's existing server configuration with that published registry row. Numeric IDs and `sys_...` client IDs are different identifiers. |
| Ticketing registered login-start URL | Confirm the published row points to the actual deployed Ticketing OIDC start route and that it performs LOS authorization even when a local session exists. |
| Ticketing exact callback/redirect URI | Confirm Ticketing's configured callback is an exact member of the published row's `redirect_uris`, including scheme, host, path, case, query, and trailing slash. Keep the existing callback; the switch page is not an OIDC callback. |

Reuse Ticketing's existing client secret in its server-side Replit Secrets.
Neither this report nor the manifest needs it. Possession of the original secret
is verified through the existing authenticated code exchange, not by displaying
or rotating credentials. Do not export secret hashes or private signing keys.

An authorized operator can verify nonsecret registration metadata using the
existing published database's read-only connection:

```sql
BEGIN READ ONLY;
SELECT id, name, client_id, launch_url, redirect_uris
FROM systems
ORDER BY id;
ROLLBACK;
```

Match Ticketing by its existing client ID and confirmed project URL, not name
alone. If its production entry is missing or mismatched, report that fact. This
task does not authorize recreating it or changing grants. The one workspace
registry read in this inspection used a read-only transaction; no records were
modified. Do not point tests at a production database or copy development data.

## Exact release/configuration requirements

Before requesting publication approval:

1. Obtain and verify the six live values above. Fill only the nonsecret production
   manifest fields. Existing live issuer, Clerk bindings, database, accounts,
   registrations, keys, secrets, and user grants must remain intact. A valid live
   Clerk session must map to an existing permitted Portal account; do not silently
   provision or relink one to make a test pass.
2. Ensure the release includes **all** current backend scope/userinfo/navigation
   source and frontend switch components, not just the pre-feature published
   revision. The actual-app tests confirm these backend modules are mounted.
3. Verify the published router serves the rebuilt frontend at `/switch-system`,
   `/switch-system/:id`, and `/authorize`, and routes `/api/*` to Express,
   including the existing Clerk proxy. The Express app itself has no static SPA
   server/catch-all. Preserve the existing hosting architecture; do not invent
   a second server or let frontend fallback return HTML for API requests.
4. Confirm Ticketing's successful local integration requests
   `openid email profile los:systems`, discovers the pinned published issuer,
   retains access tokens server-side, and proxies userinfo with subject/session
   binding. Reuse its completed implementation and existing client credentials.
5. Use the feature tests/build above. This feature needs **no schema migration,
   database push, account import, registry reseed, or secret rotation**. Existing
   deployment/startup hooks must not be repurposed for provisioning during this
   release. Operator bootstrap secrets are not needed for Switch System.
6. Prepare the concrete backend/frontend release with the existing production
   configuration for review. **Publication requires the owner's explicit
   approval.** No deploy/publish command was run by this inspection.

After an approved deployment, before declaring live integration complete:

- Public discovery must return the exact issuer and advertise `los:systems`.
  Discovery is cached with `public, max-age=300`; refresh Ticketing's discovery
  cache or account for that five-minute window before diagnosing stale metadata.
- The unauthenticated catalog API must return JSON 401 with `no-store`, not HTML
  or a redirect. A directly loaded switch page must serve the updated frontend,
  not just an old SPA `index.html` that happens to return 200 for every path.
- Reauthenticate the authorized Ticketing test session to obtain a newly scoped
  token; old ten-minute tokens do not acquire the scope retroactively. Verify
  `sub`, current Ticketing numeric ID, and the user's actual grant-filtered catalog.
- Complete Ticketing → an already-granted destination → Ticketing in a real
  browser using the same canonical LOS session. Validate the existing callback
  and client authentication without logging codes, tokens, cookies, or secrets.
- Exercise expiry/denial/identity-mismatch paths with controlled test fixtures or
  an authorized test environment. Token expiry must produce safe reauthorization
  or central-selector fallback; an expired Portal session must require sign-in.
  Never add production permissions just to perform acceptance tests.
- Smoke-test existing password sign-in, older OIDC clients without the scope,
  existing local roles, and administrator/access-request screens. Confirm current
  tracking behavior; no global logout or immediate local-session revocation is
  introduced by this release.

The existing `ticketing-switch-system-preflight.mjs` can check public deployment
boundaries once the manifest values are verified. Until then it deliberately
stops before making HTTP requests. Publication readiness is conditional on those
configuration and hosting checks; local test success does not resolve them.
