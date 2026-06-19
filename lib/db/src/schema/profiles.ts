/**
 * Profiles — user account data for all auth providers.
 *
 * The `id` is the provider UID:
 *   • Supabase (email / social OAuth) → Supabase user UUID
 *   • Firebase (phone OTP, legacy)     → Firebase UID
 *   • OTP (HMAC-signed server token)   → phone-derived UUID
 *
 * This table is written exclusively by the Express API server
 * (POST /api/auth/mark-verified) after token validation —
 * the client cannot write directly.
 */
import { pgTable, text, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const profiles = pgTable("profiles", {
  id:          text("id").primaryKey(),
  provider:    text("provider").notNull().default("email"),
  identifier:  text("identifier"),
  isVerified:  boolean("is_verified").notNull().default(false),
  verifiedAt:  timestamp("verified_at",  { withTimezone: true }),
  displayName: text("display_name"),
  createdAt:   timestamp("created_at",  { withTimezone: true }).notNull().defaultNow(),
  updatedAt:   timestamp("updated_at",  { withTimezone: true }).notNull().defaultNow(),
});

export const insertProfileSchema = createInsertSchema(profiles).omit({ createdAt: true, updatedAt: true });
export const selectProfileSchema = createSelectSchema(profiles);

export type InsertProfile = z.infer<typeof insertProfileSchema>;
export type Profile       = typeof profiles.$inferSelect;
