/**
 * VPS / External Server Configuration
 *
 * Stores SSH credentials and deploy settings for external VPS nodes
 * (DigitalOcean, Hetzner, etc.) that can optionally receive live traffic
 * when toggled in the Admin Panel.
 */
import { pgTable, serial, text, boolean, timestamp } from "drizzle-orm/pg-core";

export const vpsConfigs = pgTable("vps_configs", {
  id:            serial("id").primaryKey(),
  label:         text("label").notNull(),
  ip:            text("ip").notNull(),
  port:          text("port").notNull().default("22"),
  username:      text("username").notNull().default("root"),
  sshKey:        text("ssh_key"),          // PEM private key (stored encrypted-at-rest by Postgres)
  sshPassword:   text("ssh_password"),     // alternative auth — key is preferred
  deployPath:    text("deploy_path").default("/app"),
  deployCommand: text("deploy_command"),   // e.g. "cd /app && git pull && pnpm i && pm2 restart all"
  healthUrl:     text("health_url"),       // optional HTTP endpoint to probe (e.g. http://IP:8080/api/healthz)
  isActive:      boolean("is_active").default(false),
  isRoutedLive:  boolean("is_routed_live").default(false),  // true = traffic is actively directed here
  lastStatus:    text("last_status").default("unchecked"),  // "connected"|"failed"|"deploying"|"unchecked"
  lastTestedAt:  timestamp("last_tested_at",   { withTimezone: true }),
  lastDeployedAt: timestamp("last_deployed_at", { withTimezone: true }),
  deployLog:     text("deploy_log"),       // last 4 KB of deploy stdout+stderr
  notes:         text("notes"),
  createdAt:     timestamp("created_at",  { withTimezone: true }).defaultNow(),
  updatedAt:     timestamp("updated_at",  { withTimezone: true }).defaultNow(),
});

export type VpsConfig = typeof vpsConfigs.$inferSelect;
