import { pgTable, serial, text } from "drizzle-orm/pg-core";

export const notices = pgTable("notices", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
});
