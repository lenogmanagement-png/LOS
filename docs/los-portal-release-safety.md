# LOS Portal release safety and rollback

Prepared 2026-10-14. Historical Switch System release instructions only.

**Superseded for account recovery by [account-recovery-release-readiness.md](account-recovery-release-readiness.md).** Recovery adds required migrations and access restrictions. The older fallback revisions described below are unsafe after recovery has been used; they must never be used for this release. No publication has been performed or authorized.

## Administrator protection

Server startup no longer imports or calls `bootstrapSuperadmin`. Both retained
bootstrap secrets remain untouched. Deployments and autoscale starts cannot use
them to create, promote, or relink accounts. The operator provisioning module
remains available for separately authorized maintenance; no endpoint was added.
Keep `LOS_SWITCH_SYSTEM_ENABLED=false` in production and development.

## Release preparation

Include all modified and untracked Switch System implementation, generated
clients/types, release scripts, fixtures, and documentation in the release commit.
The release source archive is generated from that commit, with a SHA-256 manifest.
Compiled output is built from source, not taken from the previous publication.
Only the changed backend requires a new build; previous feature tests are not
repeated. Verify the compiled backend has no bootstrap provisioning code.
No database schema, database package, lockfile, authentication configuration,
registration, grant, or deployment workflow changes are required.

## Rollback evidence and remaining gate

`bb25e5e0284b4772c83c365a9b4a04b1c194bb85`, dated 2026-10-13 03:25:48 UTC,
has the commit message `Published your App`. This identifies a source candidate,
not proof of a successful or retained hosted deployment. Deployment-service
metadata/history is unavailable in this session. Before approval, verify in the
existing publishing console the last working build ID, success status, source
revision, and whether that artifact can be restored. Record that evidence.

The old revision also invokes administrator bootstrap on startup. Do not deploy
that raw revision with retained bootstrap secrets. A separate fallback source
archive based on that revision removes only the startup invocation/import and
sets the regular-user flag false. It is a fallback candidate, not a verified
hosted artifact; build/review it through the existing publishing pipeline before
relying on it. Its original database schema is retained unchanged.

## Safe procedure after publication approval

1. Record the verified last working deployment/build ID and current deployment
   settings without exposing secret values. Confirm the existing production
   database has an available recovery point. Do not clone development data into
   production, restore a database, rotate credentials, or change Clerk bindings.
2. Use the prepared release source and the existing build/start configuration.
   Keep the same production database, issuer, keys, registrations, grants, and
   workflows. Reject any proposed schema/data change before publishing.
3. If normal login or existing Portal functions regress, restore an application
   build only. A retained artifact is eligible only if its startup cannot invoke
   bootstrap with the retained secrets; otherwise use the reviewed safe fallback.
   Preserve current production settings and the false feature flag.
4. Do not use Git merge/post-merge for rollback: the existing
   `scripts/post-merge.sh` calls `pnpm --filter db push`. Use the publishing
   application-artifact mechanism or the prepared source snapshot instead.
5. Do not restore database/authentication snapshots as part of application
   rollback. Such restores would discard records created since the snapshot.
   No migrations, account import, reseed, or grant changes belong to this release.
   Application rollback cannot undo earlier Clerk/database provisioning changes.

Until hosted build retention and production recovery availability are verified,
the recommendation remains NO-GO even though source preparation is complete.
