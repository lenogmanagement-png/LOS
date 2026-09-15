import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { systems } from "./systems";

// Who has Lenog PORTAL open (a heartbeat from each signed-in page) and which system they last opened through it.
export const presence = pgTable("presence", {
  accountId: text("account_id").primaryKey().references(() => accounts.id, { onDelete: "cascade" }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  lastSystemId: integer("last_system_id").references(() => systems.id, { onDelete: "set null" }),
  lastSystemAt: timestamp("last_system_at", { withTimezone: true }),
});
