import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  fullName: text("full_name").notNull(),
  // sysadmin ("System Admin") manages home page announcements; superadmin manages everything.
  role: text("role", { enum: ["user", "sysadmin", "superadmin"] }).notNull().default("user"),
  historicalLastLoginAt: timestamp("historical_last_login_at", { withTimezone: true }),
  loginHistoryCheckedAt: timestamp("login_history_checked_at", { withTimezone: true }),
  // Tombstones preserve identity, grants and history; deleted accounts cannot authenticate.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: text("deleted_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
