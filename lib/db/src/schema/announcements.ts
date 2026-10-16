import { boolean, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { bytea } from "./columns";

// Slides in the home page announcement carousel, managed by Announcers, System Admins and superadmins.
// A slide is shown when visible and inside its optional start/end window, in sortOrder.
export const announcements = pgTable("announcements", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  summary: text("summary").notNull().default(""),
  body: text("body").notNull().default(""),
  linkUrl: text("link_url"),
  visible: boolean("visible").notNull().default(true),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  sortOrder: integer("sort_order").notNull().default(0),
  // Banner image, served by GET /api/announcements/:id/image.
  image: bytea("image"),
  imageType: text("image_type"),
  imageUpdatedAt: timestamp("image_updated_at", { withTimezone: true }),
  createdBy: text("created_by"),
  // Copied so the byline survives the author's account being removed.
  createdByName: text("created_by_name").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
