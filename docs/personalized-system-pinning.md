# Personalized system pinning — review notes

The homepage adds per-account pins and remembers the selected All Systems / My Pinned Systems tab. Pin changes update immediately, save automatically, and roll back with an error message if saving fails. Pinned cards retain the API's alphabetical order, followed by the existing access-first ordering of the remaining cards. Both views reuse SystemCard, including previews, details, access requests and original Open System links.

All Systems retains the existing request-access cards. Their pin controls are disabled until the employee has access. This preserves the portal's existing discovery and request-access behavior. New accounts and existing accounts without preferences default to All Systems with no pins.

## Files changed

- `artifacts/lenog/src/pages/app.tsx`: tabs, filtering, ordering, empty state, save/load feedback.
- `artifacts/lenog/src/components/system-card.tsx`: independent pin button, tooltip, pressed state and focus styles.
- `artifacts/lenog/src/hooks/use-homepage-preferences.ts`: identity-scoped query cache, automatic saving, optimistic updates, rollback and periodic refresh.
- `artifacts/api-server/src/routes/homepage-preferences.ts`: authenticated GET preferences, PUT selected tab, PUT individual pin.
- `artifacts/api-server/src/routes/index.ts`: mounts the new router.
- `lib/db/src/schema/homepage-preferences.ts` and `lib/db/src/schema/index.ts`: additive Drizzle schema exports.
- `lib/db/migrations/20261027_homepage_preferences.sql`: additive, rerunnable migration.
- `lib/api-spec/openapi.yaml`: new endpoint contracts.
- `lib/api-client-react/src/generated/{api.ts,api.schemas.ts}` and `lib/api-zod/src/generated/api.ts`, `lib/api-zod/src/generated/types/{index.ts,homepagePreferences.ts,homepagePreferencesTab.ts,homepageTabInput.ts,homepageTabInputTab.ts,systemPinInput.ts}`: regenerated clients, types and validation.
- `artifacts/api-server/scripts/test-homepage-preferences.ts`, `artifacts/api-server/scripts/test-homepage-preferences-ui.mjs`, and `package.json`: focused integration/browser tests and commands.
- This review note.

The pre-existing changes in `docs/system-data-connection.md` were left untouched.

## Database and authorization

The migration creates only `homepage_preferences` and `system_pins`. No existing user, system, access, session, or integration rows are updated or backfilled. `homepage_preferences.account_id` references the existing account ID. A composite foreign key from a pin to `system_access(account_id, system_id)` prevents unauthorized pins and removes pins when grants are revoked. The read endpoint also joins current access grants. Regranting access does not restore a revoked pin.

Every endpoint uses the existing account/session middleware. Writes also use the existing cross-site write guard. Request bodies cannot select a different account, the tab is constrained in the database, writes are idempotent, and responses use `Cache-Control: no-store`. Preference read failures fall back to All Systems without disabling the existing system launch links.

The migration was rehearsed twice in an isolated temporary test schema and then applied to the positively identified development/Preview Helium database in Step 1. Both tables and their constraints are present there. Production database identity and schema remain unverified; Preview migration is not evidence of production migration. No production migration, deployment or publication was performed.

## Verification

Passed: workspace typecheck; 5 PostgreSQL integration tests; 5 homepage browser scenarios (desktop, fresh browser load, mobile, load error/retry, save error/rollback); 14 navigation tests; 14 OIDC release tests; 12 existing navigation browser scenarios; 3 proxy/session routing regression tests; frontend and API builds. The frontend build succeeds with sourcemap-location warnings in existing UI components and a large-bundle advisory; no dependency or bundling changes were made.

Commands:

```sh
pnpm run typecheck
pnpm run test:homepage-preferences
PORT=5173 BASE_PATH=/ pnpm --filter @workspace/lenog run build
pnpm run test:homepage-preferences-ui
pnpm run test:switch-system-release
pnpm --filter @workspace/api-server run build
```

The database tests use real PostgreSQL in an isolated schema and mock only Clerk identity/login tracking. They cover defaults, all six systems, idempotent changes, persistence across requests, independent accounts/tabs, invalid inputs, spoofed account IDs, authentication, cross-site writes, revocation, foreign-key enforcement, and unchanged existing account/system/grant records. The temporary schema is deleted after testing.

Browser tests load the real homepage, card, tab, header and Switch System components with fixture accounts and HTTP responses, plus the built stylesheet. They cover pin/unpin for six cards, stable ordering, both tabs, the empty-state return button, independent users, restoring preferences after remount/login and a fresh browser load, tab keyboard navigation, pin focusability, expansion/collapse, original launch URLs, unauthorized controls, loading failures/retry, save failures/rollback, and desktop/mobile layout. Pinning must cause no launch navigation. Existing navigation/OIDC tests separately exercise launches, denied/expired sessions, switcher states, and permission enforcement.

Live Clerk logout/login and the internal screens of the external integrated systems require environment-specific acceptance testing. Those systems and authentication code were not changed.

## Final correction and release assessment

The final review reproduced a frontend cache isolation race: a failed preference save completing after an identity change could roll the previous account's preferences into the current account's cache. Saves now have an account-specific mutation key, and rollback/refetch operations retain the originating query key. The new fixture browser regression covers both pending pin and tab saves. It does not claim interactive Clerk verification.

The release regression run also corrected one stale account-deletion test assertion: the existing active login tracker excludes deleted accounts, while history remains retained in SQL. No deletion, tracker, authentication or role behavior was changed.

See [the final release checklist](personalized-system-pinning-release.md) for current integration classifications, migration sequencing, evidence and remaining production gates.
