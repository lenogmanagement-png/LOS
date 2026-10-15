import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";

// Provider ticket IDs only, never bearer values. Recovery revokes outstanding
// tickets before sessions so an old ticket cannot mint a new session afterward.
export const signInTickets = pgTable("sign_in_tickets", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, table => [index("sign_in_tickets_account_idx").on(table.accountId)]);
