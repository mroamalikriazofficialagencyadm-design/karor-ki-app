/**
 * Self-Healing Monitor Database Schema
 *
 * Tables:
 *   video_health   — per-YouTube-video-ID health tracking (active / inactive / replaced)
 *   app_health_log — rolling log of automated API route pings (last 500 entries)
 */
import {
  pgTable, text, serial, integer, timestamp,
} from "drizzle-orm/pg-core";

// ── video_health ──────────────────────────────────────────────────────────────
export const videoHealth = pgTable("video_health", {
  videoId:       text("video_id").primaryKey(),
  title:         text("title"),
  /** "active" | "inactive" | "replaced" | "unknown" */
  status:        text("status").notNull().default("unknown"),
  /** Non-null when status = "replaced" — the ID of the substitute video */
  replacementId: text("replacement_id"),
  /** How many consecutive checks returned a non-healthy result */
  failCount:     integer("fail_count").notNull().default(0),
  lastCheckedAt: timestamp("last_checked_at"),
  lastHealthyAt: timestamp("last_healthy_at"),
  createdAt:     timestamp("created_at").defaultNow().notNull(),
});

export type VideoHealthRow = typeof videoHealth.$inferSelect;

// ── app_health_log ────────────────────────────────────────────────────────────
export const appHealthLog = pgTable("app_health_log", {
  id:          serial("id").primaryKey(),
  routeName:   text("route_name").notNull(),
  url:         text("url").notNull(),
  /** "healthy" | "degraded" | "down" */
  status:      text("status").notNull(),
  latencyMs:   integer("latency_ms"),
  httpCode:    integer("http_code"),
  /** Error message when status is not "healthy" */
  error:       text("error"),
  checkedAt:   timestamp("checked_at").defaultNow().notNull(),
});

export type AppHealthLogRow = typeof appHealthLog.$inferSelect;
