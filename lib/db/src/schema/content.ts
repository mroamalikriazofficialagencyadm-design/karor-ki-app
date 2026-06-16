/**
 * Auto-Content Robot Database Schema
 *
 * Tables:
 *   content_channels — IPTV channels fetched from public free-to-air sources
 *   content_movies   — Public-domain movies from Internet Archive
 *   content_reels    — Short public-domain clips for the Reels section
 *   content_health_log — Link validation event log (last 1000 events)
 */
import {
  pgTable, text, serial, integer, boolean, timestamp, varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// ── content_channels ──────────────────────────────────────────────────────────
export const contentChannels = pgTable("content_channels", {
  id:           serial("id").primaryKey(),
  externalId:   text("external_id").notNull().unique(),  // e.g. "CGTN.cn" from iptv-org
  name:         text("name").notNull(),
  logo:         text("logo"),
  category:     text("category").notNull(),              // news | kids | documentary | ...
  country:      varchar("country", { length: 4 }),
  language:     text("language"),
  streamUrl:    text("stream_url").notNull(),            // primary HLS/m3u8 URL
  altStreamUrl: text("alt_stream_url"),                 // backup
  sourceRepo:   text("source_repo").default("iptv-org"),
  isActive:     boolean("is_active").default(true),
  failCount:    integer("fail_count").default(0),        // consecutive health-check fails
  lastChecked:  timestamp("last_checked"),
  lastHealthy:  timestamp("last_healthy"),
  latencyMs:    integer("latency_ms"),
  addedAt:      timestamp("added_at").defaultNow(),
});

export const insertContentChannelSchema = createInsertSchema(contentChannels).omit({
  id: true, addedAt: true,
});
export type InsertContentChannel = z.infer<typeof insertContentChannelSchema>;
export type ContentChannel = typeof contentChannels.$inferSelect;

// ── content_movies ────────────────────────────────────────────────────────────
export const contentMovies = pgTable("content_movies", {
  id:           serial("id").primaryKey(),
  archiveId:    text("archive_id").notNull().unique(),   // e.g. "CharlieChaplin1921"
  title:        text("title").notNull(),
  description:  text("description").default(""),
  year:         integer("year"),
  thumbnailUrl: text("thumbnail_url"),
  streamUrl:    text("stream_url").notNull(),            // mp4 or ogv direct URL
  pageUrl:      text("page_url"),                       // archive.org detail page
  category:     text("category").default("documentary"),
  language:     text("language").default("en"),
  durationSecs: integer("duration_secs"),
  isActive:     boolean("is_active").default(true),
  failCount:    integer("fail_count").default(0),
  lastChecked:  timestamp("last_checked"),
  lastHealthy:  timestamp("last_healthy"),
  addedAt:      timestamp("added_at").defaultNow(),
});

export const insertContentMovieSchema = createInsertSchema(contentMovies).omit({
  id: true, addedAt: true,
});
export type InsertContentMovie = z.infer<typeof insertContentMovieSchema>;
export type ContentMovie = typeof contentMovies.$inferSelect;

// ── content_health_log ────────────────────────────────────────────────────────
export const contentHealthLog = pgTable("content_health_log", {
  id:         serial("id").primaryKey(),
  targetType: text("target_type").notNull(),   // "channel" | "movie"
  targetId:   integer("target_id").notNull(),
  url:        text("url").notNull(),
  status:     text("status").notNull(),         // "healthy" | "dead" | "timeout" | "error"
  httpCode:   integer("http_code"),
  latencyMs:  integer("latency_ms"),
  checkedAt:  timestamp("checked_at").defaultNow(),
});

export type ContentHealthLog = typeof contentHealthLog.$inferSelect;
