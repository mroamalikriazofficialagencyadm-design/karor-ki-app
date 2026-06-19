/**
 * Admin Notifications — real-time feed for new users, payments, system alerts
 */
import { pgTable, serial, text, boolean, jsonb, timestamp } from "drizzle-orm/pg-core";

export const adminNotifications = pgTable("admin_notifications", {
  id:        serial("id").primaryKey(),
  type:      text("type").notNull(),   // "new_user" | "payment" | "ban" | "system"
  title:     text("title").notNull(),
  body:      text("body"),
  data:      jsonb("data"),
  isRead:    boolean("is_read").default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type AdminNotification = typeof adminNotifications.$inferSelect;
