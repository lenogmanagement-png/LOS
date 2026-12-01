import { sql } from "drizzle-orm";
import { check, foreignKey, integer, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";
import { systemAccess } from "./systems";

export const homepagePreferences = pgTable("homepage_preferences", {
  accountId: text("account_id").primaryKey().references(() => accounts.id, { onDelete: "cascade" }),
  tab: text("tab", { enum: ["all", "pinned"] }).notNull().default("all"),
  systemsView: text("systems_view", { enum: ["detailed", "simple"] }).notNull().default("detailed"),
}, table => [
  check("homepage_preferences_tab_valid", sql`${table.tab} IN ('all', 'pinned')`),
  check("homepage_preferences_systems_view_valid", sql`${table.systemsView} IN ('detailed', 'simple')`),
]);

// Pins depend on the access grant: revocation removes the pin without changing access.
export const systemPins = pgTable("system_pins", {
  accountId: text("account_id").notNull(),
  systemId: integer("system_id").notNull(),
}, table => [
  primaryKey({ columns: [table.accountId, table.systemId] }),
  foreignKey({ columns: [table.accountId, table.systemId], foreignColumns: [systemAccess.accountId, systemAccess.systemId] }).onDelete("cascade"),
]);
