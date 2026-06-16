/**
 * Bot Configuration & Activity Log
 *
 * bot_settings  — one row per (section × country) toggle.
 *                 country = "ALL" means the bot runs for every country.
 * bot_run_log   — append-only activity log; pruned to last 500 rows.
 */
import {
  pgTable, text, serial, integer, boolean, timestamp, varchar,
} from "drizzle-orm/pg-core";

// ── bot_settings ──────────────────────────────────────────────────────────────
export const botSettings = pgTable("bot_settings", {
  id:               serial("id").primaryKey(),
  section:          varchar("section", { length: 10 }).notNull(), // "movie"|"drama"|"clip"|"live"
  country:          varchar("country",  { length: 3 }).notNull().default("ALL"),
  enabled:          boolean("enabled").notNull().default(true),
  runIntervalHours: integer("run_interval_hours").notNull().default(24),
  dailyLimit:       integer("daily_limit").notNull().default(20),
  lastRunAt:        timestamp("last_run_at"),
  nextRunAt:        timestamp("next_run_at"),
  totalAdded:       integer("total_added").notNull().default(0),
  createdAt:        timestamp("created_at").defaultNow().notNull(),
});

export type BotSetting = typeof botSettings.$inferSelect;

// ── bot_run_log ───────────────────────────────────────────────────────────────
export const botRunLog = pgTable("bot_run_log", {
  id:         serial("id").primaryKey(),
  section:    varchar("section", { length: 10 }).notNull(),
  country:    varchar("country",  { length: 3 }).notNull(),
  itemsAdded: integer("items_added").notNull().default(0),
  status:     varchar("status", { length: 10 }).notNull().default("ok"), // "ok"|"error"|"skipped"
  message:    text("message"),
  ranAt:      timestamp("ran_at").defaultNow().notNull(),
});

export type BotRunLogEntry = typeof botRunLog.$inferSelect;
