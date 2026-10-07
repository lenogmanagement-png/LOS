// Run after applying lib/db/migrations/20261007_login_tracking.sql.
// Import Clerk's last successful sign-in, without inventing historical session counts.
import { clerkClient } from "@clerk/express";
import { db, accounts, pool } from "@workspace/db";
import { and, eq, isNull } from "drizzle-orm";

try {
  const pending = new Set(
    (
      await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(isNull(accounts.loginHistoryCheckedAt))
    ).map((row) => row.id),
  );
  let updated = 0;
  for (let offset = 0; pending.size > 0; offset += 100) {
    const { data: users } = await clerkClient.users.getUserList({
      limit: 100,
      offset,
    });
    if (users.length === 0) break;
    for (const user of users) {
      if (!pending.has(user.id)) continue;
      await db
        .update(accounts)
        .set({
          historicalLastLoginAt: user.lastSignInAt
            ? new Date(user.lastSignInAt)
            : null,
          loginHistoryCheckedAt: new Date(),
        })
        .where(
          and(eq(accounts.id, user.id), isNull(accounts.loginHistoryCheckedAt)),
        );
      pending.delete(user.id);
      updated++;
    }
  }
  console.log(
    `Login history checked for ${updated} accounts; ${pending.size} accounts remain unknown.`,
  );
} finally {
  await pool.end();
}
