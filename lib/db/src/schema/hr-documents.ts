import { sql } from "drizzle-orm";
import { check, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { bytea } from "./columns";

// Files HR shares with every employee: Employee Handbook, All Memos and Policies.
export const hrDocuments = pgTable("hr_documents", {
  id: serial("id").primaryKey(),
  section: text("section", { enum: ["handbook", "memos", "policies"] }).notNull(),
  name: text("name").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  content: bytea("content").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  check("hr_documents_section_valid", sql`${table.section} IN ('handbook', 'memos', 'policies')`),
]);
