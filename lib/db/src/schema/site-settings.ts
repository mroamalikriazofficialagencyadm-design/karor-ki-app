/**
 * Site Settings — key/value store for admin-editable platform config
 * e.g. social links, platform name, contact info
 */
import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const siteSettings = pgTable("site_settings", {
  key:       text("key").primaryKey(),
  value:     text("value").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export type SiteSetting = typeof siteSettings.$inferSelect;
