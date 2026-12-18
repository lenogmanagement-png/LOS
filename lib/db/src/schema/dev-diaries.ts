import { boolean, date, index, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

// Max Dev Diaries: one plain language entry per improvement that went live in a Lenog system.
// Entries arrive from closed tickets and merged development work through the keyed ingest
// endpoint (POST /api/integration/dev-diaries), from the built-in backfill, or by hand from
// Announcers, System Admins and superadmins. source_key makes every source idempotent.
export const devDiaryEntries = pgTable("dev_diary_entries", {
  id: serial("id").primaryKey(),
  // "ticket:76", "pr:hrms:17", "story:ecs-payroll" or "manual:<uuid>"; never reused.
  sourceKey: text("source_key").notNull(),
  // ticket, project or manual. Only manual entries can be deleted; the others are hidden instead,
  // so the ingest and backfill can never bring a removed entry back.
  source: text("source").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  benefit: text("benefit").notNull().default(""),
  system: text("system").notNull(),
  kind: text("kind").notNull(),
  deliveredOn: date("delivered_on", { mode: "string" }).notNull(),
  ticketRefs: text("ticket_refs").array().notNull(),
  requestedBy: text("requested_by"),
  visible: boolean("visible").notNull().default(true),
  // Set when a person edits the entry; the ingest then leaves its wording alone.
  editedAt: timestamp("edited_at", { withTimezone: true }),
  editedByName: text("edited_by_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("dev_diary_entries_source_key_unique").on(table.sourceKey),
  index("dev_diary_entries_delivered_on_idx").on(table.deliveredOn),
]);
