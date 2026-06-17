/**
 * DMCA Reports — copyright takedown request log.
 *
 * When a DMCA report is filed:
 *  - A row is created here with status "pending"
 *  - After 3+ reports on the same media_id, the media item is soft-deleted automatically
 *  - Admins can review and mark "resolved" or "rejected"
 */
import { pgTable, serial, integer, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const dmcaReports = pgTable("dmca_reports", {
  id:            serial("id").primaryKey(),
  mediaId:       integer("media_id"),           // null if reporting by URL only
  mediaTitle:    text("media_title"),
  mediaUrl:      text("media_url"),
  reporterEmail: text("reporter_email").notNull(),
  reason:        text("reason").notNull(),       // "copyright" | "inappropriate" | "other"
  description:   text("description"),
  status:        text("status").notNull().default("pending"), // pending | resolved | rejected
  reviewedAt:    timestamp("reviewed_at"),
  createdAt:     timestamp("created_at").defaultNow().notNull(),
});

export const insertDmcaSchema = createInsertSchema(dmcaReports, {
  reporterEmail: z.string().email(),
  reason:        z.enum(["copyright", "inappropriate", "other"]),
  description:   z.string().max(2000).optional(),
}).omit({ id: true, status: true, reviewedAt: true, createdAt: true });

export type InsertDmcaReport = z.infer<typeof insertDmcaSchema>;
export type DmcaReport       = typeof dmcaReports.$inferSelect;
