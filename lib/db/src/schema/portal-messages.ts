import { sql } from "drizzle-orm";
import { index, pgTable, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const portalMessages = pgTable("portal_messages", {
  id: serial("id").primaryKey(),
  senderId: text("sender_id").notNull(),
  senderName: text("sender_name").notNull(),
  clientMessageId: uuid("client_message_id").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
}, table => [
  uniqueIndex("portal_messages_sender_client_idx").on(table.senderId, table.clientMessageId),
  index("portal_messages_visible_idx").on(table.id).where(sql`${table.removedAt} IS NULL`),
]);
