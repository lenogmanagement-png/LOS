# Lenog PORTAL

Private staff login with superadmin-managed registration and password-reset requests.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

_Populate as you build — short repo map plus pointers to the source-of-truth file for DB schema, API contracts, theme files, etc._

## Architecture decisions

- Clerk handles passwords and sessions; the local accounts table is the application access allowlist. Never grant access or superadmin rights automatically to the first person who signs in.
- Login has no emailed verification code, by the owner's decision (2026-09-14). Clerk's Device Trust would require one on every new device and can't be switched off for Replit-managed Clerk, so the login page posts to `/api/auth/password-sign-in`, which checks the password with Clerk's Backend API and returns a 60-second sign-in token that the page redeems with `signIn.ticket()`. Clerk still throttles its Backend API password check after 4 wrong passwords for a user (429, even for the right password, without locking the account), and the route passes that on as "too many attempts". On top of that it enforces 5 failures per email per 15 minutes (`sign_in_attempts`) plus 30 attempts per network, and refuses banned, locked, or unregistered accounts.
- Signed-in users have an Account menu (profile, change own password, request access). Changing a password needs the current one, is limited to 10 tries per account per 15 minutes, and ends the user's other Clerk sessions but keeps the current one. Access requests (`access_requests`) are approved or rejected in Superadmin Portal → Access Requests. Approving one grants `system_access`, and granting access under Systems → Access also approves any matching pending requests.
- The home page lists every system (`GET /api/account/systems`), accessible ones first; others are labelled No access or Request pending. Clicking a box expands it to show the description, details and modules. Every card has a visible Open System button outside the expansion toggle, using its configured login-start address and existing LOS OIDC session. Users without access see Request Access, which opens the existing request dialog; pending requests disable that action and keep the Request pending badge. The login-start address is only sent for systems the user can open.
- System cards show a preview screenshot uploaded by a superadmin in Systems → Edit. The browser resizes it to WebP or JPEG, and the server accepts only PNG, JPEG or WebP of up to 600 KB, checked by file signature. Images are stored in `systems.preview_image` (bytea) and served to signed-in users at `/api/systems/:id/preview?v=<upload time>` with `nosniff` and a sandbox CSP; lists include `previewUrl` only when an image exists. Systems without one show a placeholder with their initials. Details and modules (`systems.details`, `systems.modules` jsonb `[{name, description}]`) are entered by superadmins in Systems → Add/Edit.
- The home page's right-hand "Who's online" panel is visible to every signed-in user. Each signed-in screen (via the top bar) posts `/api/presence/heartbeat` every 30 seconds while the tab is visible, and someone counts as online for 2 minutes after their last heartbeat. "Which system" is the last system they opened through Lenog, recorded when `/api/oidc/authorize/approve` issues a code and shown for an hour. Lenog can't see activity inside a system or when someone leaves it. Data is in the `presence` table.
- Superadmin Portal → Activity log reads `audit_log` (`GET /api/admin/audit-log`, newest first, `before` cursor). Server routes call `audit(res, action, target, details)` from `artifacts/api-server/src/lib/audit.ts` after each change: users, roles, reset and access requests, systems (create, edit with changed fields, secret, access added and removed, preview, remove), imports, own password changes, and the live superadmin setup. Actor and target names are copied into each entry. Log writes never fail the request, and details must never include passwords, secrets, hashes or tokens.
- Roles are `user`, `sysadmin` (shown as "System Admin") and `superadmin`. Superadmins change roles in Superadmin Portal → Users (`PUT /api/users/:id/role`). The server serializes role changes and refuses to move the last superadmin to any other role.
- The home page opens with a Steam-style announcement carousel for all staff (`GET /api/announcements`: visible and inside the optional start/end window, in `sort_order`). System Admins and superadmins manage it at `/manage/announcements` (`/api/manage/announcements`, `requireAnnouncementManager`): create, edit, hide or schedule, reorder, and delete. New announcements go first. Banners go through the same image checks as system previews, are stored in `announcements.image`, and are served at `/api/announcements/:id/image?v=`; staff only get images of live announcements. Every change is written to the activity log. Lenog roles never reach connected systems: ID tokens carry no role.
- Initial superadmin provisioning is an operator-only action after the owner supplies their work email and name. Never expose a public bootstrap or registration endpoint.
- Password resets are reviewed manually in the app, not automatically emailed. The superadmin must verify the requester's identity and share the replacement password through a trusted channel.
- Lenog is an OpenID Connect provider for other systems (authorization code + PKCE S256, ES256 ID tokens, `email_verified: true`, no consent screen). The issuer is `https://<first REPLIT_DOMAINS entry>/api` unless `OIDC_ISSUER` is set; clients compare it character for character, so changing domains breaks every connected system until they update. Sign-in state lives in Clerk in the browser, so `/api/oidc/authorize` redirects to the `/authorize` app page, which calls `/api/oidc/authorize/approve`. Access is per user, granted by the superadmin, and re-checked at token and userinfo time. Client secrets are stored only as SHA-256 hashes and shown once. Signing keys are generated on first use and stored in `sso_keys`, so dev and published databases have separate keys and issuers. The other side's contract is in `docs/sso-integration.md`.
- Published Lenog has its own production database, created at first publish as a copy of development data (so it started with dev's signing key, systems and accounts); later publishes only apply schema changes. Dev and published also use separate Replit-managed Clerk environments (pk_test/sk_test vs pk_live/sk_live), so each person has a different Clerk user ID per environment, and copied accounts point at dev IDs until moved. Changes to systems or accounts in dev never reach production. Administrator provisioning is operator-only in `artifacts/api-server/src/lib/superadmin-setup.ts`. Server startup no longer imports or invokes it: retained bootstrap secrets cannot create, promote, or relink accounts during deployment. Do not use Republish for provisioning. Existing credentials and permissions are preserved.
- Superadmin Portal → Import users creates Lenog accounts from another system's JSON export (`{users:[{email, fullName, passwordHash}]}`) so staff keep their passwords. ODOS hashes (`scrypt:<salt hex>:<key hex>`, Node scrypt defaults, 64-byte key, salt text as input) are sent to Clerk as `scrypt_werkzeug` digests `scrypt:16384:8:1$<salt>$<key>`, and Task Management System bcrypt strings (`$2a$/$2b$/$2y$`) as `bcrypt` unchanged; anything else is created without a password. Imports always use the `user` role, leave existing emails untouched, and can grant access to one system. The route has its own 2mb JSON limit and must never log its body.

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
- Switch System: `docs/switch-system-integration.md` documents the authenticated Portal selector (`/switch-system`), checked destination links (`/switch-system/:id`), navigation APIs, and optional `los:systems` userinfo catalog. Existing client scopes, ID token claims, registry records and access grants are preserved. Run `pnpm run test:system-navigation` for database-free security checks and `pnpm run test:system-navigation-ui` for Chromium fixture checks. External module integrations and live registry/browser verification remain required before deployment.
- Ticketing release readiness: `docs/switch-system-release-readiness.md`. `pnpm run test:switch-system-release` combines navigation security, actual-app authorization/code/token/userinfo tests with in-memory DB and mocked Clerk, browser fixture checks, and existing proxy-address regressions. No real DB/Clerk writes. The current workspace has only development ODOS; published Portal URL and Ticketing registration remain unverified. Publication still requires the owner's explicit approval.

- Safe Switch System rollout: `docs/switch-system-pilot-deployment.md`. Backend defaults to pilot mode (`LOS_SWITCH_SYSTEM_ENABLED` unset/false); existing superadmins and exact IDs in `LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS` still need existing system grants. Only literal `true` enables regular users. Scope always advertised; excluded users get identity-only userinfo and 403 on new catalog/launch APIs. Frontend uses authenticated `/api/navigation/status`, never a Vite flag. `pnpm run verify:switch-system-build` audits compiled artifacts without starting the app. No migration or registry updates.
