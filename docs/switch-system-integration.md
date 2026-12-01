# LOS Switch System integration

The release now defaults to pilot-only availability. Discovery/API routes can be
published while regular users stay disabled. See [safe pilot deployment](switch-system-pilot-deployment.md)
for server-only flags, behavior, and go/no-go checks. Existing superadmins and
selected pilot accounts still require their existing system grants.

See [Ticketing release readiness](switch-system-release-readiness.md) for the
latest actual-app OIDC test evidence and the remaining published configuration
and deployment requirements. Run `pnpm run test:switch-system-release` for the
complete database-free release checks.

For a standalone package to copy into the existing Ticketing project, see
[Ticketing handover](handoff-ticketing-switch-system.md), its nonsecret
[configuration manifest](ticketing-switch-system-config.json), and the optional
[read-only preflight helper](ticketing-switch-system-preflight.mjs). Published
values remain explicitly unresolved until verified; the documented example IDs
below are not production registry identifiers.

The LOS Portal now provides a central switch page and an opt-in OIDC userinfo
catalog. Both use the existing registry and per-user `system_access` grants.
This change requires no database migration, account import, secret rotation, or
changes to existing registrations or permissions.

## Completed in this project

- Every rollout-eligible Portal screen with a loaded account has a **Switch System**
  dropdown. It reloads current grants when opened and hides stale data while
  loading or after an error.
- `/switch-system` is a standalone selector. It does not visit `/app` or the
  **Your systems** homepage.
- `/switch-system/<system-id>` validates the Portal session and obtains the
  currently registered, authorized login-start URL before navigating there.
- `GET /api/navigation/systems` returns only `{id, name, launchUrl}` for current
  grants. `GET /api/navigation/systems/<id>/launch` rechecks the grant and returns
  `{redirectTo}`. These APIs require the existing Clerk session and registered
  Portal account. They do not accept a LOS OIDC token instead of that session.
- Both navigation APIs return `Cache-Control: no-store`. Invalid IDs return 400;
  unavailable, removed, unauthorized, or unsafe destinations return 403. Missing
  authentication returns 401. No caller-supplied URL or user ID selects a target.
- Optional scope `los:systems` adds `authorized_systems` and `current_system_id`
  to the existing userinfo response for rollout-eligible users. Discovery always
  advertises the extension. Excluded users retain identity-only userinfo.
- `/api/navigation/status` reports authenticated runtime eligibility. The new
  catalog/launch APIs also enforce the gate and return 403 with
  `code: switch_system_disabled` for excluded accounts; direct URLs cannot bypass it.
- Existing clients without that scope keep their identity-only userinfo payloads.
  ID token claims, audiences, issuer, signing keys, client credentials, PKCE,
  token lifetimes, and authorization/token access checks retain their existing
  behavior. Access-token verification also rejects missing or malformed required
  identity/expiry claims; existing LOS-issued tokens contain those claims.
- Unsafe registry URLs are omitted from the new navigation mechanism. No stored
  URL is repaired or rewritten; existing homepage behavior is unchanged.

The new handlers only read registry and permission data. Normal Portal
authentication and target OIDC transactions retain their existing login/presence
tracking writes. Merely opening a switch menu does not create a system visit.

## Environment and configuration

Use the existing issuer and client configuration in each module. Derive endpoint
URLs from discovery; do not construct them from a development Portal hostname.
The issuer ends in `/api`, while Portal page URLs are under the Portal application
origin, for example `https://<published-portal-host>/switch-system`.

Reuse an existing trusted Portal application URL setting if one exists. Otherwise
add a server-side setting named `LOS_PORTAL_URL` containing the canonical deployed
Portal application URL. Expose only this nonsecret base URL to the switcher. Pin
it in configuration; never take it from an untrusted browser query, token claim,
or incoming Host header. Replit preview/private deployment access gates are
separate from LOS login and may prevent a browser round trip in development.

The inspected workspace database contained only **ODOS**, pointing to development
Replit URLs. It does not establish the contents of the published registry or the
relationship between ODOS and OPS. In the correct published Portal environment,
review all six existing registrations, login-start URLs, exact callback URLs,
and access grants. Do not copy the development database, recreate clients, or
overwrite production registrations. Report missing entries for owner resolution.

## Minimum integration: central selector

Each module can immediately use the central mechanism by adding a normal
top-level **Switch System** link to:

```text
<LOS_PORTAL_URL>/switch-system
```

The user selects any currently authorized registered system and is sent to its
login-start endpoint. The Portal uses its browser Clerk session; the source
module need not provide any token. If that session has expired, the existing LOS
login page retains the switch route as the return destination. A valid module
session alone cannot establish a new LOS session.

An existing dropdown, such as Ticketing's, can link each authorized entry to:

```text
<LOS_PORTAL_URL>/switch-system/<registered-system-id>
```

Prefer this checked link over a cached `launchUrl`: it rechecks the latest grant
and registry URL on selection. Use the ID supplied by LOS, never an ID inferred
from names, a fixed six-system array, or another environment. All six registered
systems can appear; only those granted to this user are selectable. In a module
dropdown, mark or disable the current source using `current_system_id`.

## Native dropdown catalog through userinfo

For Ticketing's existing dropdown or another module's native dropdown:

1. In the existing OIDC login-start handler, request
   `openid email profile los:systems`. Preserve the current client, issuer,
   callback URL, state, nonce, and PKCE implementation. This scope is optional;
   it does not grant access to any destination.
2. After the existing validated callback, retain the LOS access token and its
   expiry only in a protected server-side session or token store. If the current
   session mechanism cannot safely retain credentials, use the central-selector
   integration until that storage is designed. Do not put tokens in browser
   localStorage, URLs, frontend bundles, logs, or cross-module messages.
3. Add a local authenticated `GET /api/los/systems` endpoint. Authenticate with
   this module's existing session and permissions middleware. Read the access
   token associated with that session, then call the discovered LOS userinfo
   endpoint over HTTPS using `Authorization: Bearer <access-token>`, from the
   backend. Do not expose the raw token to the browser or broaden Portal CORS.
4. Verify userinfo `sub` exactly matches the stored subject from the validated ID
   token and pinned issuer. Use `(issuer, sub)` for the identity association. Do
   not accept an email or subject supplied by the browser. Validate the catalog
   shape and return only the catalog/current-system data, with `no-store`.
5. On each dropdown opening, obtain fresh data from that local endpoint. Hide
   prior entries during loading, errors, session changes, and expiry. Do not
   treat a cached catalog or ID token as a fresh access decision. If the extension
   is absent, offer the central selector instead of inventing a system list.
6. Build links to the checked Portal page using the configured Portal URL and
   numeric registry ID. Keep `launchUrl` as navigation metadata; never fetch
   destination launch URLs from the server or send them source-module tokens.

Example userinfo response with the scope (IDs below are illustrative):

```json
{
  "sub": "the-verified-los-user-id",
  "email": "staff@example.com",
  "email_verified": true,
  "name": "Staff Member",
  "authorized_systems": [
    { "id": 21, "name": "Ticketing System", "launchUrl": "https://ticketing.example.com/sso/start" },
    { "id": 34, "name": "HRMS", "launchUrl": "https://hrms.example.com/sso/start" }
  ],
  "current_system_id": 21
}
```

## Expiry, reauthorization, and local session behavior

LOS access/ID tokens last **600 seconds**. Authorization codes last **60 seconds**
and are single-use. LOS has **no refresh-token grant**. Do not implement a refresh
request, extend token acceptance, or use an ID token as a userinfo bearer token.

When a module's catalog token expires, clear its catalog. Offer **Continue in LOS**
to `/switch-system`, or send a selected known registry ID to its checked switch
page. LOS then validates its own browser session and the destination grant.
This fallback works without renewing the source module token. It requires no
password while the LOS browser session remains valid.

To restore the native catalog, initiate a new top-level OIDC authorization-code
transaction through the source module's existing login-start route, even if its
local session is still valid. If that route short-circuits to the dashboard for
already signed-in users, add an explicit reauthorization mode. Generate fresh
state, nonce, and S256 PKCE values; bind them to the initiating browser session
and a validated local return path. Do not forward an arbitrary `returnTo` URL.

For renewal of an existing session, retain its original issuer/subject and local
session expiry. Require the renewed token to match that identity; a different LOS
user must go through the module's deliberate account-switch/sign-in flow instead
of attaching another user's token to the existing session. Successful token
renewal updates the catalog token and returns to the initiating local page; it
does not indefinitely extend the module's LOS session.

If using `prompt=none`, handle `login_required` with an explicit sign-in/continue
action; do not automatically retry forever. Normal authorization uses the existing
LOS login page when needed. Userinfo 401 can also mean a removed source grant or
client, not just expiry: stop after a controlled retry and handle `access_denied`
from authorization. Service failures must hide the catalog rather than preserving
stale entries. Local password-login sessions without a LOS identity/token should
use the central selector; do not silently link identities or create privileges.

Each destination starts its own OIDC transaction. Its login-start route must
perform LOS authorization when opened from the switcher, even if an older local
session exists. Validate callback state, nonce, PKCE, signature, `iss`, `aud`,
`exp`, and the authorization-response `iss` using the existing OIDC library.
Preserve local roles, rejected/disabled account decisions, and existing account
linking. Rotate the session ID when establishing a new login, using the module's
existing login/session infrastructure. No LOS role grants local administrator
privileges. The established integration contract limits LOS-created sessions to
one day; token renewal must not turn that into a sliding unlimited session.

Removing LOS access does not terminate already-open module sessions. Immediate
local-session revocation requires additional module enforcement; this Portal
feature makes no change to the existing revocation contract or global logout.

### Homepage shortcuts

Superadmins can set the button label, registered system, and optional page path
for each of the four slots in **Superadmin Portal → Homepage shortcuts**. A
blank path opens the system through its usual login-start address.

For a page such as `/reports?view=weekly`, the Portal checks the signed-in user's
current system grant and adds the page as the `returnTo` query parameter on
the registered login-start URL. The destination's login-start handler validates
the decoded value as an allowed local path, binds it to the OIDC transaction,
and redirects there after sign-in. The destination page applies its normal access
checks. Systems without `returnTo` support use their standard landing page.

Choose **External link** and enter a full HTTP or HTTPS address to send users
directly to that website. The shortcut is available to signed-in Portal users
and opens in the same tab. The external site handles any sign-in it requires.

## Required changes in each Replit project

Actual filenames and implementations cannot be verified from this Portal
workspace. The entries below specify the required code/configuration touchpoints;
inspect the named handlers in each project before editing them.

| Project | Required changes |
| --- | --- |
| Ticketing System | Reuse the existing switcher component. Replace its static/incomplete catalog integration with the local authenticated `/api/los/systems` proxy; request `los:systems` in its OIDC start handler; securely retain callback access-token expiry; point entries to the checked Portal switch route; add the expiry/central-selector behavior above. Verify its destination login-start does not bypass LOS because a local session exists. |
| HRMS | Add a header/menu Switch System control or central-selector link. For a native dropdown, add the scope in the existing OIDC start handler, callback token storage, session-gated catalog proxy, and expiry handling. Verify destination callback and local HR/department permissions remain authoritative. |
| HSE MS | Add the control/link and, for a native dropdown, the same scope, callback storage, catalog proxy, and expiry handling. Preserve existing HSE roles and disabled-account rules in the destination callback. |
| PH | Add the control/link and, for a native dropdown, the same scope, callback storage, catalog proxy, and expiry handling. Preserve PH's existing account linking and permissions. |
| OPS | First verify whether ODOS is this project or a separate system. Add the control/link and, for a native dropdown, the same scope, callback storage, catalog proxy, and expiry handling. The existing ODOS handoff mentions `sso_identities`; reuse it only if confirmed in the actual project. Preserve approved/rejected/disabled status and local roles. |
| TMS | Add the control/link and, for a native dropdown, the same scope, callback storage, catalog proxy, and expiry handling. Verify the existing handoff's `lenog_sub`, `user_permissions`, disabled-user check, and `sid` session behavior against actual source. Preserve local role/department grants and the original one-day LOS session expiry. |

For every project, verify its existing issuer/client/callback configuration in
the correct deployment. If any module lacks a working LOS OIDC client, implementing
that client is a prerequisite in its own project; a switcher link cannot replace
authentication. Never reuse another module's client secret, ID token, or session.

## Validation and deployment blockers

Local commands:

```sh
pnpm run test:system-navigation
pnpm run test:oidc-release
pnpm run test:system-navigation-ui
pnpm run typecheck
PORT=5000 BASE_PATH=/ pnpm run build
```

The navigation test suite uses real HTTP handlers, ephemeral ES256 keys, in-memory
accounts/registry/grants, and SQL compilation against a mock database. It never
connects to Postgres or Clerk. It checks the production grant query, session gates,
cross-user isolation, lack of admin bypass, fresh grants/URLs, unsafe URLs,
scope opt-in, legacy responses, token verification/expiry, source revocation,
central fallback, and closed behavior on data failures. It is not a full browser
or production OIDC test.

The UI smoke suite runs Chromium against the actual switcher, switch page, and
generated client with fixture API responses and a mocked account frame. It checks
keyboard menu opening, selection, the standalone selector, denied/expired launches,
catalog errors, stale-data hiding on reopening, empty grants, and invalid IDs.
It creates and removes temporary browser profiles. Set `CHROMIUM_PATH` if the
browser executable is not `/repl/tools/bin/chromium`. These tests do not validate
Clerk authentication, the destination's callback, or production routing.

Before recommending deployment:

1. Obtain source access to Ticketing and the other five projects, plus read access
   to the published Portal registry. Confirm the existing configuration and module
   identity mappings without editing production records.
2. In an appropriate test environment, check the Portal dropdown and central
   selector with mouse and keyboard, narrow screens, signed-out users, expired
   sessions, no grants, unavailable destinations, and failed API requests.
3. Complete a browser OIDC round trip from Ticketing to each authorized target
   and back. It must never visit the homepage or prompt for a password while LOS
   remains signed in. Test with and without an existing destination session.
4. Verify denied and removed grants at menu retrieval and after the menu has
   loaded. Check token expiry after ten minutes, source access removal, account
   identity mismatch, destination disabled users, and LOS session expiry. Confirm
   there are no redirect loops or fallback links that grant access.
5. Verify older integrations still authenticate without requesting `los:systems`,
   keep their local permissions, and produce the existing tracking events. Test
   password sign-in, access requests, and administrator screens as smoke checks.

No deployment, database push, production registration update, module code change,
or live browser sign-in was performed as part of this Portal implementation.
