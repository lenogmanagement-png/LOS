import { index, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";

// One row per authenticated Clerk session, regardless of tab count or page refreshes.
export const loginSessions = pgTable(
  "login_sessions",
  {
    sessionId: text("session_id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    signedInAt: timestamp("signed_in_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("login_sessions_account_idx").on(table.accountId)],
);

// Recorded only after a valid OIDC code exchange. Copy names so history survives system removal.
export const systemVisits = pgTable(
  "system_visits",
  {
    id: serial("id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    systemId: text("system_id").notNull(),
    systemName: text("system_name").notNull(),
    signedInAt: timestamp("signed_in_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("system_visits_account_idx").on(table.accountId),
    index("system_visits_time_idx").on(table.signedInAt),
  ],
);
