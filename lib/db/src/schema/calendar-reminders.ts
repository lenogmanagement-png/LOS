import { sql } from "drizzle-orm";
import { check, date, index, pgTable, serial, text } from "drizzle-orm/pg-core";

export const calendarReminders = pgTable("calendar_reminders", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  details: text("details").notNull().default(""),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
}, table => [
  index("calendar_reminders_dates_idx").on(table.endDate, table.startDate),
  check("calendar_reminders_date_order", sql`${table.endDate} >= ${table.startDate}`),
]);
