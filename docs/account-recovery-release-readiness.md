# Account recovery: deployment readiness and operator runbook

The owner requested password-reset re-enablement on 2026-10-22 and subsequently confirmed that the latest recovery-enabled version fully replaced the old deployment. After that confirmation, a conservative verified cutoff of `2026-10-22T03:50:30.000Z` was recorded in `.replit` as production `LOS_ACCOUNT_RECOVERY_LEGACY_DRAINED_AT`, with `LOS_ACCOUNT_RECOVERY_INITIATION_ENABLED=true`. The 65-second gate allows initiation at or after `2026-10-22T03:51:35.000Z` once these settings are applied to the running production app. This records a cutoff after the confirmed shutdown, not a claim about the exact earlier stop instant. Source configuration has been updated; applying the live hosting configuration has not been verified from this workspace.

Assessment date: 2026-10-15. **NO-GO for production publication.** Development implementation and rehearsals pass, but production schema, original identity mappings, backup recovery, and hosted deployment retention cannot be verified with the available workspace bindings. No production migration, publication, account reactivation, password change, or environment change has been performed. This document supersedes older release safety instructions for recovery rollback.

## Findings and priorities

| Priority | Finding | Resolution / remaining gate |
| --- | --- | --- |
| P0 | Consumed Clerk ticket caused recovery HTTP 503 | Fixed. Only HTTP 400 with exclusively `sign_in_token_cannot_be_revoked_code`, or missing-ticket HTTP 404, is terminal. All other provider errors fail closed. Every active session, including redeemed-ticket sessions, is subsequently revoked. Real Clerk confirms the fix. |
| P0 | Old publication rollback would bypass forced changes/session cutoffs/version revocation | Fixed strategy: retain this recovery-aware code and additive schema; freeze initiation only. Completion and authentication restrictions always remain enforced. Earlier published code is ineligible. Hosted availability still requires operator evidence. |
| P0 | Old workers minted untracked 60-second tickets | Backend gate defaults off; prepared production configuration is off. Stop/drain every old worker, record that UTC instant, wait at least 65 seconds, then explicitly enable initiation. New workers track provider ticket IDs and serialize issuance/recovery. |
| P0 | Production database/Clerk identity mapping and Redzuan state unknown | Blocked externally. Only development bindings are present. Explicit production read-only connections and canonical published URL are still required; never infer production from a Git commit label or a workspace environment name. |
| P0 | Production backup/restoration and hosted rollback unverified | Blocked externally. An actual disposable PostgreSQL dump/restore passes; it does not prove a production recovery point or hosted artifact retention. |
| P1 | `IF NOT EXISTS` could silently accept incompatible columns | Fixed. Migration validates existing types/nullability/defaults and ticket keys/index, uses bounded lock/statement timeouts, and aborts transactionally on drift. Isolated rehearsal preserves records, email uniqueness and recovery restrictions. |
| P1 | Real authentication-provider coverage was insufficient | Expanded real development Clerk suite covers 14 checks, including ticket redemption/revocation, JWT middleware, role denials, sessions, expired/reissued credentials, mandatory new password, rollback freeze, bans, identity mismatch, preserved identity/history and audit privacy. Four disposable provider identities are removed after each run. |
| P1 | Recovery files were untracked | All implementation, generated clients/types, migrations, tests and runbook belong in the release commit. Source packaging rejects a dirty tree, verifies required files, pins tools/lockfile/migration hashes and reproduces identical archive bytes. See manifest for exact commit/hash. |

## Verified implementation and development evidence

- Superadmin page protection hides Registered Users/recovery controls from users and system admins. Direct API calls independently require an active, unrestricted Superadmin; the transaction rechecks actor role, deleted/reset state and authentication version under the shared administration lock. Cross-site writes and rate limits are enforced.
- Reactivation updates the original account only after its exact Clerk ID/email is verified. Original ID, email, name, role, grants, audit and activity history survive. Existing bans/locks and identity mismatches require review. Creating a deleted email still returns a distinct 409 and never bypasses uniqueness or creates/relinks an identity.
- Temporary credentials contain 192 random bits, are hashed at rest, expire after 30 minutes, and are displayed once in a no-store response outside query/mutation caches. Exchange is single-use and returns only a 256-bit, five-minute password-change challenge. It grants no Clerk ticket or Portal/SSO session. The new password must differ from the temporary value and meet Portal/Clerk requirements. Completion clears recovery hashes, revokes sessions/tickets and requires normal sign-in.
- Session invalidation uses the original Clerk session creation timestamp, not a refreshed JWT issue time. Existing sessions on unchanged accounts remain compatible. Recovery increments authentication versions and deletes pending OIDC codes; old access tokens, including legacy tokens without the new version claim, cannot regain `/userinfo` access after completion. Legacy version-zero tokens continue working for unchanged accounts.
- Activity Log entries include actor, affected original account, server timestamp, action and safe metadata. No password, bearer ticket, challenge, JWT, or stored recovery hash is returned by profile/list APIs or included in audit events. Audit failure rolls back database changes; if Clerk changed first, access remains restricted and completion can safely retry.
- Existing deletion protects self/last active Superadmin, preserves tombstones/history, and rejects deleted users across Portal, password sign-in, administration and OIDC paths.

Reproduce from the committed source with development bindings only:

```sh
pnpm install --frozen-lockfile
pnpm run test:account-recovery-release
PORT=5000 BASE_PATH=/ pnpm run build
pnpm run verify:switch-system-build
pnpm run verify:account-recovery-build
```

The complete release suite has 116 checks/scenarios (23 recovery backend, 13 deletion backend, 10 recovery browser, 8 deletion browser, 40 navigation/OIDC/proxy, 8 migration/restore, 14 real Clerk), plus the login-tracker regression suite. Database fixtures use isolated schemas and independent sequences; existing staff rows and public sequences are untouched. The real-Clerk suite requires test keys, creates only marked disposable identities, and verifies cleanup. Never run writing tests against production. Existing nonfatal Vite sourcemap and large-bundle warnings remain; they do not fail the build.

Private local evidence lives under `.local/readiness/`, outside Git and release archives. Production verification fields remain false until independently evidenced. A successful development test is not production verification.

## Read-only production inspection and Redzuan identification

Use `pnpm run inspect:account-recovery-production` only with explicitly authorized production secrets bound securely as `LOS_READONLY_DATABASE_URL` and `LOS_READONLY_CLERK_SECRET_KEY`. Use a database principal restricted to read-only access and the correct existing live Clerk instance. Do not put credentials into commands, messages, logs or committed files. The script requires a live Clerk key, rejects workspace substitution, performs only Clerk GETs, and enforces a read-only repeatable-read database transaction with timeouts. Missing bindings abort before connecting. Its private report is `.local/readiness/production-readonly.json`.

Review the database binding fingerprint against the deployment console, schema types/defaults/constraints, legacy login tracking prerequisites, case-normalized email collisions, and original IDs/reference counts. Check provider settings separately: correct live instance/domain, password support, account verification/ban/lock status, allowed sign-in paths and session policy. The Clerk secret itself is privileged even though the inspection script only reads; scope its access through the authorized operator and never use it in tests.

For `redzuan@lenog.com.my`:

1. Find every original `accounts` row using case-insensitive, trimmed email comparison; inspect deleted state, original ID, role and reference counts without reading password hashes. Check deletion audit evidence and any account/identity import history.
2. Read the exact original Clerk ID and independently query the email in that same live instance. Require exactly one matching Portal account and one matching Clerk identity, with identical IDs and matching registered email; stop on missing, mismatched, duplicate, banned or locked identities. A provider-only identity or previously hard-deleted identity requires separate investigation; do not automatically recreate or relink it.
3. If the original Portal row is soft-deleted and the original identity is intact, record the current role/grants/history baseline and verify the employee through a known contact. After separate production approval and all deployment gates, a Superadmin may use Reactivate on that original account. It preserves its permissions; any desired permission changes require a separate explicit role/grant action.
4. If already active, use Reset password rather than Reactivate. Do not create another account. Recheck original ID, grants and history after the approved operation, and confirm the actor/target/time in Activity Log.

Redzuan is absent from the available development database and development Clerk instance. That does **not** establish anything about the production account. No production eligibility or identity match is claimed.

## Migration, backup and restoration gates

Review `lib/db/migrations/20261015_soft_delete_accounts.sql` only if tombstone columns are missing, followed by `lib/db/migrations/20261015_account_recovery.sql`. The recovery migration adds eight account metadata columns, `oidc_codes.auth_version`, and indexed sign-in-ticket metadata. Defaults `false`, `0`, and nullable cutoffs preserve existing authentication on unaffected accounts. No identities, email constraints, roles, grants or historical records are rewritten. It expects the existing login-tracking/OIDC schema; inspect those prerequisites first.

Before any approved production migration:

1. Record the exact production binding, schema inventory, current row/reference counts, live Clerk instance, source commit, migration hashes, current hosted build/settings and deployment owner. Resolve schema drift explicitly; never use `db push`, an automatic merge hook, destructive repair, or development data import.
2. Confirm a managed encrypted production recovery point and retention policy. Take a fresh consistent full database backup using the hosting provider or PostgreSQL custom-format dump with securely bound PG environment variables. Protect database dumps as secrets; include accounts, grants, activity/audit, sessions, OIDC codes, signing keys and recovery metadata. Record timestamp/LSN where available, checksum, encryption location and restore access owner. A database backup cannot restore Clerk passwords or undo revoked sessions.
3. Restore that backup into a separate, access-controlled recovery database with no live application workers, email sender, scheduled jobs or live Clerk integration. Use a compatible PostgreSQL tool version. Validate schema/constraints, counts/reference integrity, identity/permission/history baselines and recovery flags, cutoffs, hashes and authentication versions. Record actual recovery duration, recovery-point age and approved RTO/RPO. Delete the validation copy under retention policy. Never test by restoring over the live database.
4. Only after explicit approval, execute the reviewed migrations through the authorized database maintenance path. Their transaction and bounded timeouts prevent partial recovery schema changes. On timeout/drift, stop and review; do not drop/retype columns to force success. Compare counts and constraints afterwards. Keep recovery initiation disabled throughout migration and staged startup.

The automated rehearsal used real `pg_dump`/`pg_restore` on representative disposable records and verified exact recovery-state/history preservation and ticket foreign keys. Production compatibility and production restore evidence remain publication blockers until steps above are completed.

## Controlled rollout after explicit approval

1. Verify canonical production URL, production-only bindings, backups/restore evidence, migration compatibility, hosted artifact retention and approved employee delivery channel. Build the pinned source with the existing hosting workflow; do not promote a development build containing development bindings.
2. Apply only approved additive SQL, then start this recovery-aware backend with `LOS_ACCOUNT_RECOVERY_INITIATION_ENABLED=false`. Keep existing Clerk/database/issuer/system bindings and `LOS_SWITCH_SYSTEM_ENABLED=false`.
3. Drain/stop every old backend worker. Record the **actual** UTC instant after the last legacy worker stopped (format `YYYY-MM-DDTHH:mm:ss.sssZ`). Set `LOS_ACCOUNT_RECOVERY_LEGACY_DRAINED_AT` to that instant and wait at least 65 seconds. Clock skew/invalid/future timestamps keep the gate closed. The timestamp is an operator assertion; the application cannot itself prove hosting workers are drained.
4. Verify ordinary login with an existing unaffected account, frontend role isolation and API denials, systems/grants, history and Activity Log. Only then explicitly set `LOS_ACCOUNT_RECOVERY_INITIATION_ENABLED=true` through the approved hosting configuration. The backend requires both enablement and the elapsed drain window whenever running in production or with live Clerk credentials.
5. Perform separately approved production recovery only on the intended original account. Monitor failures without capturing request/response bodies or credentials. Retain evidence of deployment ID, source checksum, unchanged data/permissions and recovery audit events.

An independently authenticated external system can retain its own local session after Portal recovery. Portal `/userinfo` and new OIDC exchanges reject revoked authentication versions, but no cross-system logout protocol is implemented by this change. Confirm each connected system's existing revalidation/session-expiry contract before claiming immediate logout across those systems; keep their existing integrations intact.

## Secure temporary-password delivery

No transactional email reset-link sender is configured. This release uses the restricted temporary-password flow rather than claiming email delivery. The Superadmin must verify the employee through an already known company contact/HR record, confirm the displayed full name/email/original account, and select a preapproved delivery channel before generating a password. Use an access-controlled one-time secret handoff or a verified private live call. Do not send plaintext passwords in ordinary email, chat, support tickets or Activity Log; do not save screenshots or copy secrets into release evidence. Communicate the Portal address separately using a known channel.

The credential is shown only during that response; closing the dialog discards it. The employee must use it within 30 minutes and complete the new-password screen within five minutes of exchange. It cannot access the Portal or connected systems before completion, cannot be reused, and cannot become the permanent password. Normal login follows completion. If lost, expired, intercepted, or consumed without completion, reissue through the same verified Superadmin procedure; reissue invalidates both prior stages and sessions. Confirm the delivery owner/channel before production activation. No employee password is logged or recoverable afterward.

## Security-preserving rollback

Freeze new initiation by setting `LOS_ACCOUNT_RECOVERY_INITIATION_ENABLED=false` on **all** workers. Keep this exact tested recovery-aware artifact, or a subsequently reviewed artifact retaining every recovery/authentication guard. Keep the additive database schema, identity mappings, grants, versions, session cutoffs, ticket tracking, and live Clerk configuration. Existing temporary exchanges and password-change completion remain available; do not abandon employees in a reset-required state by disabling completion.

The release manifest points rollback to the same pinned code with initiation off. This is a tested recovery initiation freeze, not a claim that every possible application regression has an independent fallback. If a broader defect requires code rollback, prepare a forward repair or backport that retains these restrictions and test/build it before use. Verify retention/redeploy of the pinned recovery-aware build in the hosting service before relying on it.

Never restore older published code such as `c26deb3`, `9607cb6` or `bb25e5e`: they do not enforce the new reset/session/version restrictions (and some older startup paths provision accounts). Never run `scripts/post-merge.sh`; it automatically calls schema push. Never drop recovery columns or reset authentication versions/cutoffs during application rollback. Database or Clerk snapshot restoration is a separately approved incident operation: it can discard new history or revive old security state. Any unavoidable restore must reconcile identity/security changes after the recovery point, retain/reinstate revocation restrictions and revoke affected sessions before access resumes.

## Reproducible release artifact

Use Node 24.13.0 (`.node-version`) and pnpm 10.26.1 (`packageManager`). Commit all intended files, then run `pnpm run prepare:account-recovery-release`. The archive and manifest are written under `.local/releases/account-recovery/<full-commit>/`, with `SHA256SUMS`, tree/commit, tool versions, lockfile/migration digests, required-file inventory, disabled production gate and rollback policy. Re-running packaging must yield the same archive SHA-256.

Extract into a clean directory, install with the frozen lockfile and build/typecheck using the command above. Record archive-build verification separately from production verification. Source archives exclude secrets, local evidence and installed/built files. Deployment must rebuild using authorized production bindings; never publish a locally compiled development frontend. Packaging, local commits and building do not publish or execute migrations.

## Publication blockers to close

1. Obtain authorized read-only production access and canonical live URL; verify database schema, Clerk settings/mappings and Redzuan's original state. Resolve any drift/conflict without changing production records during inspection.
2. Evidence a fresh production recovery point, successful isolated restoration, approved RTO/RPO, and retention/redeploy of a recovery-aware hosted build. The old hosted source label alone is insufficient.
3. Have the production operator confirm the migration/drain/enable sequence, employee identity verification and approved secret handoff channel, and connected-system session contracts. Obtain explicit user approval before any publication, production migration or account operation.

Until these external gates are closed, the recommendation remains **NO-GO for production**, regardless of passing development tests.
