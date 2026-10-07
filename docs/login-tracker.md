# Login tracker

Superadmin Portal → Login tracker shows all registered users, their last login, recorded login count, and successful sign-ins to connected systems. Search by name/email, filter by login status or system, and use View systems to inspect a user's paginated system history. Summary counts cover all users; filters narrow the user table. Times use the browser's timezone.

Both `/api/admin/login-tracker` and `/api/admin/system-visits` enforce authentication and the `superadmin` role on the server. System Admins and ordinary users cannot access them.

A portal login is recorded once per authenticated Clerk session using the provider's session creation timestamp, including existing sessions first encountered after enabling the tracker. Refreshes, multiple tabs and presence heartbeats do not add logins. A system sign-in is recorded after a valid, single-use OIDC authorization code is exchanged and tokens are generated. This does not observe navigation, time spent or logout within external systems.

Existing users' last sign-in dates are imported from Clerk. Historical login counts and previous system sign-ins are unavailable; recorded counts start with this feature. Accounts without a matched provider record are shown as History unavailable, rather than Never logged in. Newly created accounts are known to have no previous sign-in.

## Deployment

Apply `lib/db/migrations/20261007_login_tracking.sql` to the target database before starting the new server. It only adds columns, tables and indexes and can be rerun. The normal database schema push also includes these additions.

With the target environment's `DATABASE_URL` and Clerk keys set, run from the repository root:

```sh
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/scripts/backfill-login-history.ts
```

This imports last-login evidence for accounts whose provider history has not been checked. It does not fabricate login events, modify provider accounts or overwrite completed baselines.

## Validation

```sh
PORT=5000 BASE_PATH=/ pnpm run build
pnpm --filter @workspace/scripts exec tsx ../artifacts/api-server/scripts/test-login-tracking.ts
```

The database-backed checks create temporary test accounts and remove them afterward. They verify superadmin guards on both routes, never/historical/current/unknown classifications, concurrent session deduplication, system counts, user/system filters, cursor pagination and invalid-query rejection.
