/**
 * Server Infrastructure Config
 * Stores primary/backup server URLs for health monitoring and auto-failover.
 */
import { pgTable, serial, text, boolean, integer, timestamp } from "drizzle-orm/pg-core";

export const serverConfigs = pgTable("server_configs", {
  id:                  serial("id").primaryKey(),
  name:                text("name").notNull(),
  url:                 text("url").notNull().unique(),
  role:                text("role").notNull().default("backup"),   // "primary" | "backup" | "monitor"
  isActive:            boolean("is_active").default(false),
  healthStatus:        text("health_status").default("unknown"),   // "online"|"degraded"|"offline"|"unknown"
  responseTimeMs:      integer("response_time_ms"),
  consecutiveFailures: integer("consecutive_failures").default(0),
  lastCheckAt:         timestamp("last_check_at", { withTimezone: true }),
  notes:               text("notes"),
  createdAt:           timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt:           timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export type ServerConfig = typeof serverConfigs.$inferSelect;
