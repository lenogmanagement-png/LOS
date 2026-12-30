# System data connection (Lenog ⇄ connected systems)

Server-to-server connection between Lenog and a connected system such as ODOS. Each app keeps its own
database; they talk only through these APIs. `/status` proves the connection both ways. The one data
endpoint a system can read is the staff list for HRMS (below).

Decisions so far (2026-10-23, owner):
- ODOS is the first system. Data flows both ways, and the system fetches when it needs data (no webhooks).
- A staff directory lists **only people who have access to that system** in Lenog. **Exception (2026-12-30, owner): HRMS** gets everyone
  registered in Lenog, because every Lenog user must be registered in HRMS. Other systems get no staff list.
- Lenog roles never reach connected systems (existing rule), and neither do passwords, hashes or Clerk IDs.

## Turning it on

Superadmin Portal → Systems → Edit → **Data connection**:
1. Tick **Allow server-to-server connection**. It is off for every system by default.
2. Enter the **System API address** (the system's base address, e.g. `https://contract-finance-dashboard.replit.app/api/lenog-integration/v1`). It's optional and only needed for Lenog → system calls.
3. **Save connection**, then **Test connection**. Lenog calls `GET <address>/status` and shows only the outcome, never the response body.

Changes are recorded in the Activity log as `system.integration_updated`. Turning the connection off
immediately stops tokens that were already issued, because every call re-checks the setting.

Dev and published Lenog have separate databases, issuers and signing keys. Turn it on in the Lenog the system actually uses.
ODOS uses published Lenog.

## System → Lenog

Uses the system's existing sign-in Client ID and secret. Nothing new is shared.

```
POST {issuer}/oidc/token
Authorization: Basic base64(urlencode(client_id) ":" urlencode(client_secret))   (client_secret_post also works)
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials&scope=los:integration
```

Response: `{ "access_token", "token_type": "Bearer", "expires_in": 600, "scope": "los:integration" }`, with no ID token.
Errors: `invalid_client` (401), `unauthorized_client` (connection off), `invalid_scope` (anything but `los:integration`).
Cache the token until about a minute before it expires. On a 401 from the API, get a new token once, then give up.

```
GET {issuer}/integration/v1/status
Authorization: Bearer <access_token>
→ 200 { "ok": true, "issuer": "...", "system": { "id": 3, "name": "ODOS" }, "time": "..." }
→ 401 { "error": "invalid_token" }   (bad/expired token, or connection turned off)
```

Integration tokens have the audience `{issuer}/integration` and `sub` = the client ID. They are rejected at
`/oidc/userinfo`, and user access tokens and ID tokens are rejected at `/integration/v1`. Limit: 120 requests per minute per address.

### Staff list (HRMS only, 2026-12-30)

```
GET {issuer}/integration/v1/staff?limit=1..500&cursor=<nextCursor>
Authorization: Bearer <access_token>
→ 200 { "items": [ { "id", "email", "fullName", "department": string | null, "hasAccess": boolean } ], "nextCursor": string | null }
→ 403 { "error": "forbidden_resource" }   (this system is not on the list below)
→ 400 { "error": "invalid_query" }
```

- Everyone registered in Lenog and not deleted, ordered by `id`. `id` is the person's `sub` at sign-in. `hasAccess` says whether they may open the calling system.
- Never Lenog roles, passwords, recovery data or phone numbers.
- Only systems whose client ID is in `LOS_STAFF_DIRECTORY_CLIENT_IDS` (comma separated) may call it. Unset means nobody can.
  Their data connection must be ticked as well. HRMS reads it to register missing people with no access; it grants nothing in Lenog.
- Tests: `pnpm run test:staff-directory`.

## Lenog → system

Lenog sends a short-lived JWT signed with its normal signing key (the same JWKS the system already uses for sign-in):

```
GET <System API address>/status
Authorization: Bearer <token>
Accept: application/json
```

The system must verify:
- signature against `{issuer}/sso/jwks.json`, algorithm `ES256`
- `iss` = the issuer, character for character (`SSO_ISSUER`)
- `aud` = `lenog-integration:<the system's client ID>`
- header `typ` = `los-integration+jwt` (this is what stops an ID token from passing as one of these)
- `sub` = `lenog`, and `exp` (tokens last 60 seconds)

Answer `200 {"ok": true}` when valid and `401` otherwise. Lenog doesn't follow redirects and waits up to 10 seconds.

## Handoff for ODOS's Claude (paste into ODOS)

> Lenog now has a server-to-server data connection. Please add the ODOS side. This is connection only; no data is exchanged yet.
>
> 1. **ODOS → Lenog client.** Add a small server-side helper that gets a token from `${SSO_ISSUER}/oidc/token` with `grant_type=client_credentials&scope=los:integration`, authenticating with the existing SSO client ID and secret (client_secret_basic). Cache it until 60 seconds before `expires_in`, and on a 401 refetch it once. Use it to call `GET ${SSO_ISSUER}/integration/v1/status` and expect `{ ok: true, system: { name } }`. Expose that as an admin-only check (e.g. a "Lenog connection" status in ODOS admin, or a script). Never send the token or secret to the browser, and never log them.
> 2. **Lenog → ODOS endpoint.** Add `GET /api/lenog-integration/v1/status`. It is not behind session/cookie auth or CSRF checks. Verify the `Authorization: Bearer` JWT with jose: `createRemoteJWKSet(new URL(`${SSO_ISSUER}/sso/jwks.json`))`, `issuer: SSO_ISSUER`, `audience: \`lenog-integration:${SSO_CLIENT_ID}\``, `typ: "los-integration+jwt"`, `algorithms: ["ES256"]`, and require `sub === "lenog"`. Return `200 { ok: true, system: "ODOS" }` when valid and `401` otherwise. Return no data.
> 3. Reply with the published base address (expected `https://contract-finance-dashboard.replit.app/api/lenog-integration/v1`) so the Lenog superadmin can enter it and press Test connection.
>
> Full contract: this document (`docs/system-data-connection.md` in the Lenog workspace).

## Lenog's own per-person reads (TMS open tasks, 2026-12-02)

Lenog calls `GET <System API address>/people/<account id>/open-tasks?email=<lowercase email>` for the home page card.
The token is the usual `los-integration+jwt` (60 s) plus `resource: "open-tasks"`, `htm: "GET"`, `htu` (path and query relative to the API address, byte for byte) and `jti`.
It has **no `caller` claim**: relayed tokens always carry one, so a system calling through the relay can never use this endpoint.
TMS answers `{ linked, total, items: [{ id, title, status, currentStatus, priority, dueDate, department, parentTitle, updatedAt }] }`, at most 50 items.

## v2 proposal: system-to-system data relay. **PROPOSED, NOT APPROVED, DO NOT BUILD**

Drafted on 2026-10-23 by LOS from ODOS's proposal, and revised after TMS's review.
Nobody builds until our user approves this section directly.

Flows requested: ODOS contracts and manpower → TMS; TMS tasks, workload (and optionally routine work) → ODOS; TMS attendance → ODOS.
TMS attendance is *meeting roll-call* (present, late or absent per session), not workforce attendance. The owner is still confirming they want it.
Systems never call each other directly. Every request goes through Lenog, which checks the link and signs the forwarded call.

### A. Lenog relay

**Links** are managed by a superadmin in Lenog:
- A link is caller → target plus an explicit list of resources. It is off until created, each direction is separate, and every change goes in the Activity log as `system.link_*`.
- A call is allowed only when all of these hold: the caller's connection is on; the target's connection is on and it has an API address; and the link exists and lists the resource.
  Every call re-checks all of them.

**Caller API**, using the caller's existing `los:integration` token:
```
GET {issuer}/integration/v1/links
→ 200 { "targets": [ { "id": 7, "clientId": "sys_…", "name": "Task Management System 2", "resources": ["tasks","workload"] } ] }

GET {issuer}/integration/v1/relay/{targetId}/{resource}?{query}
```
- Use `targetId` from `/links`, never hard-coded. Each system's own ID comes back in `GET /integration/v1/status` → `system.id`.
- `resource` must match `^[a-z][a-z0-9-]{0,63}$`. The query can be up to 2 KB and is forwarded byte for byte. Only GET is supported.

**Forwarded call:** `GET <target API address>/{resource}?{query}` carries a relay token. It has the same `typ` (`los-integration+jwt`), `iss`, `sub` (`"lenog"`) and `aud` (`lenog-integration:<target client_id>`) as `/status` tokens, plus:
```
"caller":   { "id": 3, "clientId": "sys_…", "name": "ODOS" },
"resource": "tasks",
"htm":      "GET",
"htu":      "/tasks?updatedSince=2026-10-01T00:00:00Z&limit=500",
"jti":      "<uuid>"
```
- The token is valid for **30 seconds** and is minted for exactly one forwarded request.
- `htu` is the path and query **relative to the System API address**, exactly as Lenog sent them, so it doesn't depend on the host name the target's proxy sees.
  It always starts with `/`, and it is `/{resource}` followed, when the query isn't empty, by `?` and the raw query.
  The query bytes are the caller's raw query string exactly as Lenog received it, and are never decoded or re-serialized. An empty query, or a bare `?`, gives `/{resource}` with no `?`.
  Lenog rejects (400 `invalid_query`) any query containing bytes that a URL parser would rewrite in transit: anything outside printable ASCII `!`–`~`, plus `#`, `"`, `<`, `>`, `\`, `^`, `` ` ``, `{`, `|` and `}`.
  So the bytes in `htu` are the bytes on the wire, and targets compare byte for byte against the received path and query, with their API base prefix stripped.
- `/status` keeps today's checks and ignores these claims.
- **Data endpoints must:**
  1. require `caller`, `resource`, `htm`, `htu` and `jti`;
  2. check that `htm` equals the request method and `htu` equals the received path and query relative to their API base;
  3. check that `resource` matches the endpoint;
  4. reject a `jti` they've already seen within its lifetime, using an in-memory cache of at least 60 seconds.
     This is best effort on autoscaled apps with no shared cache. The 30-second expiry and the `htm`/`htu` binding are the real protection;
  5. allowlist callers by `caller.clientId`. `id` differs between dev and published, and Lenog has no slugs; never use `name`.

**Responses to the caller**: Lenog's own refusals use distinct codes.
| Situation | Caller gets |
|---|---|
| Caller's token is bad or expired, or its connection is off | 401 `invalid_token` (refetch the token once) |
| No link, resource not on the link, or target's connection off or no address | 403 `link_not_enabled` |
| Unknown target | 404 `unknown_system` |
| Target answered 2xx, 400, 403, 404 or 422 with JSON ≤ 5 MB | That status and body, **unchanged** (e.g. the target's 403 `forbidden_resource`) |
| Target answered 401 | 502 `target_rejected`. This is never passed on as 401, so the caller doesn't think its own token failed. |
| Target unreachable | 502 `target_unreachable` |
| Redirect, non-JSON, another status, or a body over **5 MB** | 502 `target_bad_response` |
| Target took more than 10 s | 504 `target_timeout` |

- **Rate limit:** 120 relay calls per minute per caller system, in addition to the existing limit per address.
- **Logging:** Lenog logs caller, target, resource, status and duration, but never query values or bodies, and stores nothing.

### B. Data endpoints on each system

- **Method and checks:** GET only, under the system's API address, with the checks above, plus each target's own allowlist per resource and caller. A refusal is 403 `{"error":"forbidden_resource"}`. Bad parameters get 400. Token problems get 401 `invalid_token`.
- **Lists:** `{ "items": [...], "nextCursor": string | null }`, with `updatedSince` (ISO 8601), `cursor` and `limit` (1–500, default 100). Items are ordered by `(updatedAt, id)`.
- **Deletions:** both apps hard-delete some rows, so every list endpoint also accepts `idsOnly=true`, which returns `{ "ids": [...], "nextCursor" }` with `limit` 1–5000. Consumers use it from time to time to prune rows that no longer exist.
- **Fields:** each endpoint returns an explicit list, so new columns never leak.
- **Computed resources** are an allowed exception to the list shape; the relay passes any JSON through.
  TMS `/workload?from&to[&departmentId]` (≤ 92 days, otherwise 422) returns `{ items: [{date, person, department, routineHours, taskHours, totalHours}], nextCursor }`, with an opaque cursor over `(date, person)` and `limit` 1–500. It has no `updatedSince` or `idsOnly`.
- **Attendance** is insert-only meeting roll-call, one row per person per session (present, late or absent), with `updatedAt` = `recordedAt`.
- **Free text** (task descriptions, remarks, remark threads) is excluded unless the owner opts in.

### C. Proposed data (awaiting the owner's confirmation)

- **ODOS `/contracts`:** id, parentContractId (null for a master, set for an SRF), ctrNumber, runningNumber, srfReference, client, plant, subLocation, section, description, type, jobType, startDate, endDate, status (Ongoing/Closed/Cancelled), owners (person references), updatedAt.
  **No money fields.**
- **ODOS `/manpower`:** id, contractId, name, position, attachedTo, reportingDepartment, status, contractStart, contractEnd, updatedAt.
  Never NRIC, date of birth, salary, rates, markup or margin. Names and positions are personal data, so grant only where needed.
- **TMS:** `/tasks`, `/workload?from&to` (computed per day), optional `/routine-work`, and `/attendance` (meeting roll-call). TMS is proposing the field lists.

### D. Identity

- **`sub` is public:** one value per person, identical in every connected system (`subject_types_supported: ["public"]`). It's the Lenog account ID and stays the same for the life of the account, including soft delete and reactivation.
  Dev and published values differ, so match only published values.
- **Person reference:** `{ "lenogSub": string | null, "email": string | null, "name": string }`. Match on `lenogSub`, and use `email` as a fallback.
  `lenogSub` is null for people who never signed in through Lenog, such as TMS users who never used Lenog sign-in, or contract manpower.

## Deployment

- Migration: `lib/db/migrations/20261023_system_integration.sql` (adds `systems.integration_enabled` default false, and `systems.integration_url`). It's additive, and existing systems stay off.
  Apply it before starting this revision on an existing database.
- Discovery now lists `client_credentials` in `grant_types_supported`. `scopes_supported` is unchanged, and `los:integration` can't be requested at authorize.
- Tests: `pnpm run test:oidc-release` covers the token grant, audience separation, turn-off, the outbound token and the settings checks.
