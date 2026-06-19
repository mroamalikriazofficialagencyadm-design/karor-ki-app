/**
 * Malik — Messaging, Calling & Subscription Database Schema
 *
 * Tables:
 *   user_subscriptions  — VIP subscription records (plans are static constants)
 *   malik_rooms         — Chat rooms (direct 1:1 + group)
 *   malik_room_members  — Room membership + E2EE public keys
 *   malik_messages      — E2EE encrypted message storage (server stores ciphertext only)
 *   call_sessions       — Call history/analytics log
 */
import {
  pgTable, text, serial, integer, boolean, timestamp,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// ── user_subscriptions ────────────────────────────────────────────────────────
// One active row per user. plan_id matches the SUBSCRIPTION_PLANS constant.

export const userSubscriptions = pgTable("user_subscriptions", {
  id:                    serial("id").primaryKey(),
  userId:                text("user_id").notNull().unique(),
  planId:                text("plan_id").notNull(),
  status:                text("status").notNull().default("active"), // active | cancelled | expired
  paymentReference:      text("payment_reference"),
  stripeCustomerId:      text("stripe_customer_id"),      // Stripe Customer ID (payment vault)
  stripeSubscriptionId:  text("stripe_subscription_id"),  // Stripe Subscription ID
  cancelAtPeriodEnd:     boolean("cancel_at_period_end").notNull().default(false),
  autoRenewalEnabled:    boolean("auto_renewal_enabled").notNull().default(true),
  startedAt:             timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt:             timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt:             timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt:             timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertUserSubscriptionSchema = createInsertSchema(userSubscriptions).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertUserSubscription = z.infer<typeof insertUserSubscriptionSchema>;
export type UserSubscription = typeof userSubscriptions.$inferSelect;

// ── renewal_notifications ─────────────────────────────────────────────────────
// Stores 24-hour pre-renewal alerts triggered by invoice.upcoming webhook
export const renewalNotifications = pgTable("renewal_notifications", {
  id:             serial("id").primaryKey(),
  userId:         text("user_id").notNull(),
  subscriptionId: text("subscription_id").notNull(),
  type:           text("type").notNull().default("upcoming_renewal"),
  message:        text("message").notNull(),
  renewalDate:    timestamp("renewal_date", { withTimezone: true }).notNull(),
  read:           boolean("read").notNull().default(false),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type RenewalNotification = typeof renewalNotifications.$inferSelect;

// ── malik_rooms ───────────────────────────────────────────────────────────────
// Rooms are created per 1:1 or group conversation.

export const malikRooms = pgTable("malik_rooms", {
  id:          text("id").primaryKey(),        // nanoid
  type:        text("type").notNull(),          // 'direct' | 'group'
  name:        text("name"),                    // null for 1:1, set for groups
  createdBy:   text("created_by").notNull(),
  createdAt:   timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertMalikRoomSchema = createInsertSchema(malikRooms);
export type InsertMalikRoom = z.infer<typeof insertMalikRoomSchema>;
export type MalikRoom = typeof malikRooms.$inferSelect;

// ── malik_room_members ────────────────────────────────────────────────────────
// Each user in a room has their current E2EE public key stored here.
// Server stores the public key only — private key never leaves the client.

export const malikRoomMembers = pgTable("malik_room_members", {
  id:          serial("id").primaryKey(),
  roomId:      text("room_id").notNull(),
  userId:      text("user_id").notNull(),
  displayName: text("display_name").notNull(),
  // ECDH public key serialised as JSON-encoded SubjectPublicKeyInfo (JWK format)
  // Used by recipients to derive the shared AES-GCM key for E2EE.
  publicKey:   text("public_key").notNull(),
  joinedAt:    timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertMalikRoomMemberSchema = createInsertSchema(malikRoomMembers).omit({ id: true });
export type InsertMalikRoomMember = z.infer<typeof insertMalikRoomMemberSchema>;
export type MalikRoomMember = typeof malikRoomMembers.$inferSelect;

// ── malik_messages ────────────────────────────────────────────────────────────
// The server ONLY stores the ciphertext + IV. It cannot read message content.
// Decryption happens exclusively on client devices using the ECDH-derived key.

export const malikMessages = pgTable("malik_messages", {
  id:               serial("id").primaryKey(),
  roomId:           text("room_id").notNull(),
  senderId:         text("sender_id").notNull(),
  // AES-GCM encrypted content (base64url)
  encryptedContent: text("encrypted_content").notNull(),
  // AES-GCM 12-byte IV (base64url) — unique per message
  iv:               text("iv").notNull(),
  // Timestamp visible to recipients so they can order messages
  createdAt:        timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertMalikMessageSchema = createInsertSchema(malikMessages).omit({ id: true, createdAt: true });
export type InsertMalikMessage = z.infer<typeof insertMalikMessageSchema>;
export type MalikMessage = typeof malikMessages.$inferSelect;

// ── call_sessions ─────────────────────────────────────────────────────────────
// Call history and analytics. No call media or content is stored.

export const callSessions = pgTable("call_sessions", {
  id:              serial("id").primaryKey(),
  callerId:        text("caller_id").notNull(),
  calleeId:        text("callee_id").notNull(),
  callType:        text("call_type").notNull(),   // 'audio' | 'video'
  status:          text("status").notNull(),       // initiated | accepted | rejected | missed | ended
  durationSeconds: integer("duration_seconds"),   // null until call ends
  startedAt:       timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt:         timestamp("ended_at", { withTimezone: true }),
});

export const insertCallSessionSchema = createInsertSchema(callSessions).omit({ id: true });
export type InsertCallSession = z.infer<typeof insertCallSessionSchema>;
export type CallSession = typeof callSessions.$inferSelect;

// ── Subscription plan definitions (static — not stored in DB) ─────────────────
// Stored here for type safety and shared reference. The API serves these as-is.

export const SUBSCRIPTION_PLANS = [
  {
    id:           "monthly" as const,
    name:         "1 Month VIP",
    price:        10.00,
    currency:     "USD",
    durationDays: 30,
    badge:        "Flexible",
    badgeColor:   "blue",
    pricePerMonth: 10.00,
    savings:       0,
    popular:       false,
    bestValue:     false,
  },
  {
    id:           "quarterly" as const,
    name:         "3 Months VIP",
    price:        27.00,
    currency:     "USD",
    durationDays: 90,
    badge:        "Most Popular",
    badgeColor:   "yellow",
    pricePerMonth: 9.00,
    savings:       10,   // percent vs monthly
    popular:       true,
    bestValue:     false,
  },
  {
    id:           "annual" as const,
    name:         "1 Year VIP",
    price:        105.00,
    currency:     "USD",
    durationDays: 365,
    badge:        "Best Value",
    badgeColor:   "green",
    pricePerMonth: 8.75,
    savings:       27,   // percent vs monthly × 12
    popular:       false,
    bestValue:     true,
  },
] as const;

export type PlanId = (typeof SUBSCRIPTION_PLANS)[number]["id"];

// VIP feature flags per tier
export const VIP_FEATURES = {
  free: {
    callMinutesPerDay:   5,
    videoQuality:        "SD" as const,
    hasVIPBadge:         false,
    hasPremiumChannels:  false,
    hasPrioritySupport:  false,
    hasAdFree:           false,
    maxGroupCallMembers: 0,
    isVIP:               false,
  },
  vip: {
    callMinutesPerDay:   Infinity,
    videoQuality:        "HD" as const,
    hasVIPBadge:         true,
    hasPremiumChannels:  true,
    hasPrioritySupport:  true,
    hasAdFree:           true,
    maxGroupCallMembers: 8,
    isVIP:               true,
  },
} as const;
