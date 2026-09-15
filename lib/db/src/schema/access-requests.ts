import { integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { systems } from "./systems";

// Users asking the superadmin for access to a connected system. Approving one grants system_access.
export const accessRequests = pgTable("access_requests", {
  id: serial("id").primaryKey(),
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  systemId: integer("system_id").notNull().references(() => systems.id, { onDelete: "cascade" }),
  reason: text("reason").notNull().default(""),
  status: text("status", { enum: ["pending", "approved", "rejected"] }).notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedBy: text("resolved_by"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});
