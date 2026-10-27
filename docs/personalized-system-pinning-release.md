# Personalized pinning: release candidate and publishing checklist

## Current decision

**NO-GO for production publishing.** Development implementation/build/security checks pass after the correction below. Production database identity/schema, production authentication, interactive Clerk logout/login, and six-system end-to-end navigation are not verified. No production migration or publication is authorized or performed by this work.

This report supersedes older Preview classifications that treated every 404 or ODOS's published issuer as a confirmed Portal defect.

## Resumed release review — 2026-10-27

Implementation stopped after source packaging and successful extracted-source typecheck/frontend/backend builds, not during feature implementation. Saved results confirm 93 passing backend tests, seven passing browser groups, build/security checks and the isolated migration/recovery rehearsal. The interrupted concurrent-edit live test is retained and superseded only for renewal evidence by the read-only renewal check; interactive acceptance remains pending. No completed test suite was rerun during this review.

Credential-safe environment inspection still finds only `DATABASE_URL` targeting development `helium/heliumdb`, test-class backend/frontend Clerk keys, and no explicit production inspection bindings. Production database, live authentication and hosting configuration therefore remain **unverified**. The `.replit` production recovery settings are intended configuration, not proof of their live application. No production connection, schema mutation or deployment was attempted.

The existing candidate `1f4a0b62c5e379d5216d5178b14d1922b14b023336917f6a64cd77481ab66638` was checked before this documentation update: all 414 source files matched the working tree and archive inventory, with no intended tracked or untracked files missing. Its archive SHA-256 is `a3e2e2e2a7e603f834fc96192f68231e8b0fbf9d0abc8723393f4b2f63d16883`. The older `c771dcf...` candidate contains an outdated packaging script; do not select it. Regenerate the candidate with the existing packaging command after this documentation-only update and use that command's new directory/checksum. Prior code/build test evidence remains applicable because executable source is unchanged.

All intended source changes are saved on disk, but four tracked modifications and three untracked files remain uncommitted. A release based only on Git HEAD `6cd46a0` would omit them. Use the verified complete source archive, or ensure the approved hosting source snapshot includes these exact paths and matching manifest bytes:

- `artifacts/lenog/src/hooks/use-homepage-preferences.ts`
- `artifacts/api-server/scripts/test-account-deletion.ts`
- `artifacts/api-server/scripts/test-homepage-preferences-race-ui.mjs` (untracked)
- `docs/personalized-system-pinning.md`
- `docs/personalized-system-pinning-release.md` (untracked)
- `package.json`
- `scripts/prepare-pinning-release.mjs` (untracked)

### Shortest safe route to publishing

1. **Operator evidence required:** identify the actual production database/binding through the hosting console and provide an authorized read-only assessment of the schema gates below. Confirm the production backend `CLERK_SECRET_KEY`/`CLERK_PUBLISHABLE_KEY`, frontend `VITE_CLERK_PUBLISHABLE_KEY`, and any `VITE_CLERK_PROXY_URL` resolve to the same intended live Clerk instance on the canonical host. The frontend and backend derive publishable keys from the request/browser host where supported, so environment key prefixes alone are insufficient. Verify existing account IDs against that instance without relinking them. Record the effective issuer, public signing-key identity, recovery gates and existing integration registry without exposing secrets. The existing recovery-specific inspection script is not a complete pinning schema/authentication gate.
2. **Administrator/system-owner acceptance required:** complete the two-account interactive Clerk logout/login, refresh and browser-managed renewal checks above, restore original preferences, and record all six intended system launch/SSO/role/return outcomes in their proper environments. Confirm ODOS's exact OPS mapping and resolve unavailable/unregistered test targets through their owners. Automated fixtures and reachability do not close these gates.
3. **Operator evidence and your explicit approval required:** record a fresh production recovery point, a retained authentication-compatible rollback artifact, the exact candidate checksum, and the host's complete planned schema diff/order. If production is missing schema required by earlier releases, stop and report it as a separate prerequisite; do not bundle older migrations or broad schema synchronization into pinning. Approve only the two-table migration below against the verified existing target. Build may precede migration, but updated workers must not receive traffic until migration and schema verification succeed.
4. **Your explicit publishing approval required:** release the complete candidate through the established hosting workflow with verified production build/runtime bindings after every gate passes. Review any automatic schema propagation even if SQL was applied separately. Run the post-release smoke checks below, record outcomes and monitor errors. On failure, restore the approved compatible application artifact while retaining preference tables/rows and current authentication safeguards.

The checked-in migration SHA-256 remains `ec90b73f0743fab0eb63096a4630832360dbe84ac4700a4edbd6313b40cf031d`. This is an execution plan, not approval to migrate, provision identities, change integrations or publish. No application changes or additional automated test runs are needed merely to collect these outstanding operator/interactive acceptance records.

## Changes and scope

- Fixed a reproduced cache isolation race in `artifacts/lenog/src/hooks/use-homepage-preferences.ts`: a failed pending save could restore the previous account's preferences into the new account's cache after an identity change. Save state is now keyed by account, and rollback/invalidation retain the originating query key.
- Added `test-homepage-preferences-race-ui.mjs` to the existing pinning browser command. Both pin-save and tab-save failures are exercised across an identity change with fixture accounts and HTTP; this is not interactive Clerk verification.
- Corrected one stale assertion in `test-account-deletion.ts`. The existing login tracker and its dedicated tests exclude deleted accounts; the deletion test now expects the same behavior and continues checking preserved SQL history. No deletion, authentication, role, or tracker implementation changed.
- Added source-only packaging and this release procedure. No dependencies, integrated modules, card design, launch URLs, roles, grants, Clerk configuration, issuer, keys or deployment settings changed.
- The exact original pinning migration remains unchanged and is already applied to development/Preview only.

## Authentication evidence and limitations

Preview has one registered, eligible account. Existing active Clerk sessions belong to that account. No new account or session was created, no session was revoked, and no real access grant was changed in this final run.

Automated fixture tests verify independent pins/tabs for separate account IDs, spoofed account selectors, authorization, and revocation cleanup. The new browser tests cover identity changes during failed saves. Existing live Preview checks use a real development Clerk JWT and the existing session, not mocked server authentication.

Real browser harness checks load the actual homepage/card/hook components, call the running Preview API and PostgreSQL, and perform actual document reloads. The harness supplies the existing session context; it does not prove interactive Clerk login/logout. Real token-expiry/renewal checks exercise the existing session independently of browser-managed renewal.

One long-running live test encountered successful preference PUTs from another active Preview client during its expiry wait, so its fixed preference baseline was invalidated. That attempt is retained in `.local/readiness/pinning-final/live-auth-concurrent-edit.log`. A separate read-only renewal test compares fresh-token results with current committed database preferences rather than assuming other clients cannot edit them. This distinction is recorded instead of changing session logic.

Pending administrator acceptance:

1. Use a development/Preview environment with two existing authorized accounts. If a second account must be provisioned, that is a separate administrator decision; this run creates none.
2. Record A and B's original pins and tab. Sign in as A, choose one pin/tab, log out normally; sign in as B, choose different preferences; return to A and then B and confirm isolation after refresh and normal login. Restore both original preferences.
3. Exercise normal Clerk logout/login in the top-level Preview browser, without programmatic token injection. Confirm refresh and browser-managed token renewal preserve preferences, and no logout/redirect loop occurs.

## Six-system navigation assessment

The development registry contains only ODOS, Project Hub Version 2 (DEV), and Ticketing System Development Preview. Superadmin status does not create implicit system grants. Open System continues using the stored `launchUrl` directly; no URL is replaced by this feature.

| Requested system | Current evidence | Acceptance status |
| --- | --- | --- |
| HSEMS | No registration in this Preview database | NOT VERIFIED |
| HRMS | No registration in this Preview database | NOT VERIFIED |
| Operation / ODOS candidate | ODOS root responds 200 with title `Operation Department Operating System · Lenog`; login-start responds 302 to published LENOG, using a published callback. `docs/system-data-connection.md` explicitly says ODOS uses published LENOG. Older handover leaves the exact ODOS-to-OPS mapping unconfirmed. | Reachability PASS; intended pairing documented; exact OPS identity and full SSO/return NOT VERIFIED |
| Project Hub | Root, registered login-start and registered callback all return 404 with title `This project isn't available right now` | NOT VERIFIED: target environment unavailable; not proven Portal routing failure |
| Task Management | No registration in this Preview database | NOT VERIFIED |
| Ticketing | Root, registered login-start and registered callback all return the same project-unavailable page | NOT VERIFIED: target environment unavailable; not proven Portal routing failure |

Probes used only the existing development hosts and registered paths, without employee credentials or following redirects into production. No external configuration, registration, callback or application was changed. No authorized alternative target is established for the unavailable projects, so replacing their URLs would be speculative.

Before publishing, the administrator/system owners must make the intended test targets available and confirm each system's exact environment, issuer/client/callback pairing, Portal → System login, role/grant behavior, and return-to-Portal/normal logout where supported. Do not substitute development URLs for valid production integrations. Obtain the production registry evidence through the authorized operator, not from this development database.

## Regression and build evidence

Logs and machine-readable results are in `.local/readiness/pinning-final/`.

- Workspace typecheck, frontend build and backend build.
- Pinning PostgreSQL tests: defaults, all six fixture systems, persistence, independent users/tabs, strict bodies, authentication/CSRF, unauthorized IDs, FK revocation, migration replay, unchanged original records.
- Navigation and OIDC/auth integration suites, account recovery, account deletion, Announcer/roles, Departments/admin and login-tracking regressions.
- Isolated recovery migration and `pg_dump`/`pg_restore` rehearsal. It is not evidence of production backups or production restoration capability.
- Pinning browser desktop/mobile, fresh-page restoration, empty state, failed load/retry, failed save/rollback, keyboard tabs/focus, stable ordering, card expansion, original launch links, and two new account-change races.
- Existing navigation, recovery, deletion, roles, departments and tracker browser suites.
- Built-artifact checks for navigation, rollout gates, authentication/recovery restrictions, and absence of test fixtures/server credentials in the frontend; proxy-address security regressions.
- Live existing-session Preview API/browser checks, with original test preferences restored and no committed account/role/grant/system/authentication changes.

Frontend sourcemap-location warnings in existing UI components and the approximately 1.34 MB uncompressed / 387 KB gzip application bundle remain nonblocking advisories. No dependency upgrade, code splitting or unrelated redesign is included. Interactive and external-environment gaps remain explicitly pending regardless of automated passes.

## Production database identity and schema gate

**Exact production database target: NOT VERIFIED / unavailable.** The only database binding available here is development Helium (`heliumdb`). No authorized production-only read-only database binding or live Clerk binding is available. Do not substitute the development connection or guess a production URL from a hostname or Git commit labelled `Published your App`.

The application schema targets `public`; the operator must confirm this against the actual existing production database. Before approval, obtain a credential-safe identity record containing the production instance/database/schema and an operator-verified binding fingerprint, plus a recovery point and retained compatible application artifact.

Verify production preconditions using a read-only connection:

- `public.accounts.id` is text and remains the existing primary key.
- `public.system_access` has the existing unique/primary key `(account_id, system_id)` with text/integer columns.
- Inventory any existing `homepage_preferences` or `system_pins` tables, including their column types, nullability, keys, foreign keys and check constraints. `IF NOT EXISTS` does not validate or repair an incompatible pre-existing table: stop on drift.
- Verify the existing production user identity mapping, live Clerk bindings, canonical issuer, signing keys, session/recovery settings, system registrations and access grants without changing them.
- Review the full publishing schema diff; other development schema changes must not be smuggled into this pinning release.

## Exact migration scope

`lib/db/migrations/20261027_homepage_preferences.sql` contains a transaction and exactly two `CREATE TABLE IF NOT EXISTS` statements. It adds:

- `homepage_preferences`: text `account_id` primary key → existing account, tab default `all`, check permitting `all`/`pinned`.
- `system_pins`: composite `(account_id, system_id)` primary key → existing access grant, with cascade cleanup when that grant is removed.

Primary keys create the necessary unique indexes. The cascade direction deletes preference rows when their parent is deleted; it does not delete or alter parent accounts or grants. There are no inserts/updates/deletes/backfills, table drops, column changes, authentication changes or integrated-system data changes.

## Proposed execution procedure — pending production verification and explicit approval

1. Identify the exact existing production target and schema, verify the above preconditions and migration digest, and record a fresh recovery point and recoverable authentication-safe application artifact.
2. Determine the actual hosting migration path. Application build/startup does **not** execute this SQL file. Replit may propagate development schema changes during publishing; the operator must review its exact planned DDL and ordering. That is not proof that it executes this checked-in file.
3. Use one approved migration path. If the publishing process cannot guarantee only these additions before updated workers accept traffic, have the authorized production operator apply the exact SQL separately. Do not run `scripts/post-merge.sh`, unrestricted `drizzle-kit push`, or a force push.
4. Example for an operator-configured, verified PostgreSQL service (a template, not an identified production connection and not executed here):

   ```sh
   PGSERVICE=lenog-production-approved \
   PGOPTIONS='-c search_path=public -c lock_timeout=5000 -c statement_timeout=30000' \
   psql --no-psqlrc --set=ON_ERROR_STOP=1 \
     --file=lib/db/migrations/20261027_homepage_preferences.sql
   ```

   The service must be provisioned by the authorized operator through secure tooling. Do not place credentials in the command, repository, logs or chat. The file owns its transaction; on timeout/error stop and review before restarting updated workers.
5. Verify the two tables, defaults, constraints and indexes and compare existing account/system/grant records against the preflight baseline. Do not copy development rows into production.
6. Rebuild the reviewed source with the existing **production** bindings, preserve all authentication/integration settings, and only then release matching API/frontend workers. Development-compiled frontend assets are validation artifacts, not approved production binaries.
7. After a separately approved release, smoke-test normal login, pin/read/unpin, refresh, launch links, request access, Superadmin and Switch System, monitoring preference errors and authorization denials without logging tokens or passwords.

No production execution procedure is considered approved until its target, planned DDL, ordering, recovery evidence and operator authorization are confirmed.

## Rollback and recovery

- If migration fails, its transaction rolls back. Do not start the new application until schema verification passes.
- If application validation fails after a completed additive migration, restore a retained, reviewed application artifact that preserves all current account-recovery/session/authentication safeguards. The old application can ignore the new preference tables.
- Retain both new tables and all preference rows. Do not drop them, restore a database snapshot, reset identity mappings/session cutoffs, rotate keys, or undo grants as routine application rollback.
- Never use a Git merge/post-merge hook for rollback: it calls broad schema push. Do not choose an old deployment solely from its label; older source can contain bootstrap provisioning or lack recovery restrictions.
- A genuine data-restoration incident requires separate approval and reconciliation of all identity/security changes since the recovery point; the feature rollout does not authorize it.

## Release candidate

Run `node scripts/prepare-pinning-release.mjs` after the recorded build/backend/browser checks pass. It packages tracked source plus the explicitly listed new release files, includes working-tree corrections, verifies deterministic source bytes, records file/migration/lockfile SHA-256 values and tool versions, and sets all unverified production readiness gates to false. It does not access databases, invoke hooks, or publish.

The source archive and manifest are written under `.local/releases/pinning/<source-digest>/`. The source snapshot, not merely its base Git commit, identifies this candidate. Before an approved production release, verify its SHA-256 and build with verified production settings through the established host workflow. The supplied manifest deliberately says `readyToPublish: false` until external gates are closed.

## Final acceptance checklist

- [x] Minimal cache-isolation correction reproduced and regression-tested.
- [x] Existing authentication, permissions, integrations and card design preserved.
- [x] Preview-only additive migration verified; automated persistence/security/navigation checks pass.
- [x] Build and relevant regression suites pass after correcting the stale test assertion.
- [ ] Two existing authorized users tested interactively; original preferences restored.
- [ ] Normal interactive Clerk logout/login and browser-managed renewal verified.
- [ ] All six intended integrations verified in their proper environments, including supported return behavior.
- [ ] Production database identity/schema and production authentication bindings verified.
- [ ] Exact migration/publishing plan reviewed and explicitly approved; schema ready before traffic.
- [ ] Production recovery point and authentication-compatible hosted rollback artifact verified.
- [ ] Explicit production migration/publishing approval obtained.
