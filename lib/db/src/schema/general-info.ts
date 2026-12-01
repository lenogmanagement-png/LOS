import { sql } from "drizzle-orm";
import { check, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { bytea } from "./columns";

export const generalInfoSettings = pgTable("general_info_settings", {
  id: integer("id").primaryKey(),
  title: text("title").notNull(),
}, table => [
  check("general_info_settings_single_row", sql`${table.id} = 1`),
]);

export const generalInfoFiles = pgTable("general_info_files", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  content: bytea("content").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
