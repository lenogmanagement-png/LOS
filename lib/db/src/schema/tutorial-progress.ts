import { pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { accounts } from "./accounts";

// Which tutorial lessons each person has finished: the only thing the portal tutorial saves.
// Lessons run on dummy data in the browser; no business record is ever written by a lesson.
export const tutorialProgress = pgTable("tutorial_progress", {
  accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
  lessonId: text("lesson_id").notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.accountId, table.lessonId] })]);
