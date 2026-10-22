import { sql } from "drizzle-orm";
import {
  check,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const departments = pgTable(
  "departments",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("departments_name_unique").on(sql`lower(btrim(${table.name}))`),
    check(
      "departments_name_valid",
      sql`length(btrim(${table.name})) BETWEEN 1 AND 100`,
    ),
  ],
);
