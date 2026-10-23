# Development database files in Google Drive

The connected Drive account is Lenog Management. Development database snapshots are stored in [Lenog Portal - Development Database](https://drive.google.com/drive/folders/10Eo3NBMV4GOVZCFJMqDQPB9_9kQ4jMlw). The first snapshot was created on 2026-10-22 and contains all 15 application tables, schema, data, sequences, indexes, and constraints. Each snapshot has a verification manifest alongside it.

This is file storage of a complete development database snapshot. The running development app continues to use its existing PostgreSQL server and DATABASE_URL. Drive is not a PostgreSQL endpoint. There is no automatic synchronization or restore on startup. Production database credentials, connections, and configuration are not used or changed by this workflow.

## Refresh the Drive copy

From the workspace root:

```sh
pnpm run backup:development:drive
```

The command requires development workspace bindings and test Clerk credentials, and rejects production runtime mode. It uses only the workspace DATABASE_URL, passes PostgreSQL credentials through the child environment instead of arguments, and requests read-only database transactions. It does not modify source data or database bindings.

The existing private Drive folder is retained; no sharing permissions are added. The command writes a new dated custom-format pg_dump archive and JSON verification manifest. It compares the uploaded size/checksum, downloads the uploaded archive, verifies SHA-256, and checks that pg_restore can read its contents. Temporary local copies are deleted afterward. A successful check does not claim that a restore has been executed. The latest receipt and folder ID are retained under ignored `.local/state/google-drive-development-database.json`; connection credentials are not stored there.

The archive includes development application configuration and authentication metadata, so the script accepts only a folder owned privately by the connected Drive user. Database ownership and SQL privilege grants are omitted for portable restoration. Authentication-provider passwords and identities remain in Clerk and are not exported by pg_dump.

To restore later, use PostgreSQL's pg_restore against an explicitly chosen development destination. This command intentionally does not restore or replace a database. Never restore this development archive into production as part of this workflow.

References: [PostgreSQL pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html), [Google Drive uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads).
