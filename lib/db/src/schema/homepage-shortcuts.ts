import { sql } from "drizzle-orm";
import { check, integer, pgTable, text } from "drizzle-orm/pg-core";
import { systems } from "./systems";

export const homepageShortcuts = pgTable("homepage_shortcuts", {
  slot: integer("slot").primaryKey(),
  label: text("label").notNull(),
  systemId: integer("system_id").references(() => systems.id, { onDelete: "set null" }),
  pagePath: text("page_path").notNull().default(""),
  externalUrl: text("external_url").notNull().default(""),
}, table => [
  check("homepage_shortcuts_slot_valid", sql`${table.slot} BETWEEN 1 AND 4`),
  check("homepage_shortcuts_one_destination", sql`${table.externalUrl} = '' OR ${table.systemId} IS NULL`),
]);
