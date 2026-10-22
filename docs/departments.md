# Departments

Superadmin Portal → Departments maintains the list used by the Users tab. Add a department, rename it, or remove an unused department. Names are limited to 100 characters; leading/trailing and repeated whitespace are normalized, and names must be unique without regard to case.

Create User has an optional Department dropdown. Registered Users has an editable Department column with the same list and a Not assigned option. Existing and imported accounts remain unassigned until a superadmin selects their department. Renaming changes the label for every assigned user while preserving the department ID. Departments referenced by any account, including a soft-deleted account, cannot be removed. Assignments are retained through soft deletion and reactivation.

Department changes affect portal staff metadata only. They do not grant system access, change primary roles or Announcer permissions, or add claims to connected-system tokens. All department endpoints are superadmin-only; writes use the existing cross-site guard and serialize with role changes/deletion, revalidating the actor. List changes, user assignments, and their Activity Log entries commit together.

## Database migration

Apply `lib/db/migrations/20261022_departments.sql` to the target database before starting this revision. The idempotent, additive migration creates `departments`, adds nullable `accounts.department_id` with a foreign key, and adds the lookup and unique-name indexes. It does not create department names or assign existing accounts. Applied to the workspace development database; production deployment must apply the migration to its own database.

## Validation

- `pnpm run test:departments`: actual HTTP routes against a disposable development PostgreSQL schema, with Clerk mocked. Rehearses the migration twice, checks permissions and cross-site guards, validation/duplicates, real foreign keys, assignment/clearing, creation with/without departments, renames, assigned/deleted-account removal guards, and transactional audit rollback.
- `pnpm run test:departments-ui`: real administration components and generated API hooks against browser fixtures. Checks the Departments tab, adding/renaming/removing a department, assignment/clearing, user creation with a selected department, server failures, retry, and ordinary-user exclusion.
- `pnpm run typecheck` and the frontend/backend builds.
