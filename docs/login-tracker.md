# Login tracker

Superadmin Portal → Login tracker shows all registered users, their last login, recorded login count, and successful sign-ins to connected systems. Search by name/email, filter by login status or system, and use View systems to inspect a user's paginated system history. Summary counts cover all users; filters narrow the user table. Times use the browser's timezone.

The Dashboard tab contains only the dashboard, with two charts:

- Registration and login overview: smooth lines for registered accounts, accounts that have logged in, and accounts that haven't logged in, reconstructed over time from currently retained accounts and their earliest available login evidence. Imported provider history may only preserve a last-login date, so older adoption dates are approximate. Accounts with unavailable history are excluded from the haven't-logged-in count and identified separately.
- Total logged in per day: clustered bars for each connected system and Portal only. Each system counts distinct people with a successful recorded system sign-in on that day in Malaysia time (UTC+8), including sign-ins using portal sessions created on earlier days. Portal only counts people with a recorded portal login and no successful system sign-in that same day. Repeat visits count once per person per system; people using multiple systems appear in each system's bar. The tooltip's unique-user total deduplicates people across all systems and portal logins. Days without activity show zero. Historical provider timestamps do not fabricate daily events.

Both charts cover current, non-deleted accounts and use Malaysia time (UTC+8, `Asia/Kuala_Lumpur`). The daily chart covers the last 90 days (`LOS_LOGIN_TRACKER_DAYS` overrides it). They refresh with the tracker every 2 minutes and are independent of the user table's filters. The existing User logins and System history tabs retain their filters and history navigation. No database migration is needed for the dashboard.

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
pnpm run test:login-tracking-ui
```

The database-backed checks use a disposable development schema. They verify superadmin guards on both routes, never/historical/current/unknown classifications, concurrent session deduplication, daily distinct-user totals and Malaysia day boundaries, per-system deduplication, same-day Portal only exclusion, system visits without fresh portal sessions, system counts, user/system filters, cursor pagination and invalid-query rejection. Browser fixtures verify the smooth overview lines, clustered side-by-side system and Portal only bars, tab navigation, filter preservation, empty/error states and zero-filled daily gaps without accessing live identities.
