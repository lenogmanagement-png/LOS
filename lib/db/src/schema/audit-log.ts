import { index, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Who changed what, shown in Superadmin Portal → Activity log. Actor and target names are copied in as text,
// so entries stay readable after the account or system is removed. Never holds passwords, secrets or hashes.
export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  actorId: text("actor_id"),
  actorName: text("actor_name").notNull(),
  actorEmail: text("actor_email"),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  targetLabel: text("target_label"),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
}, table => [index("audit_log_created_at_idx").on(table.createdAt)]);
