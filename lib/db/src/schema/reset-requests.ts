import { pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const resetRequests = pgTable("reset_requests", {
  id: serial("id").primaryKey(),
  email: text("email").notNull(),
  // No longer collected: requests only ask for the work email. Kept so existing rows and the column survive publishing.
  fullName: text("full_name").notNull(),
  status: text("status", { enum: ["pending", "resolved", "rejected"] }).notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedBy: text("resolved_by"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});