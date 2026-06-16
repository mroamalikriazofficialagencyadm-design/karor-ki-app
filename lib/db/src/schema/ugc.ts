/**
 * UGC Database Schema
 * Tables: ugc_videos, live_sessions, virtual_gifts, banned_users, moderation_events
 */
import {
  pgTable, text, serial, integer, boolean, timestamp,
  varchar, jsonb, pgEnum,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// ── Enums ─────────────────────────────────────────────────────────────────────
export const moderationStatusEnum = pgEnum("moderation_status", [
  "pending", "approved", "flagged", "rejected", "auto_banned",
]);

export const violationTypeEnum = pgEnum("violation_type", [
  "nsfw", "copyright", "violence", "hate_speech", "spam",
  "misinformation", "minor_safety", "terrorism", "self_harm", "duplicate",
]);

export const giftTypeEnum = pgEnum("gift_type", [
  "rose", "star", "diamond", "rocket", "crown", "gift_box", "heart", "fire",
]);

// ── ugc_videos ────────────────────────────────────────────────────────────────
export const ugcVideos = pgTable("ugc_videos", {
  id:               serial("id").primaryKey(),
  userId:           text("user_id").notNull(),
  title:            text("title").notNull(),
  description:      text("description").default(""),
  tags:             text("tags").array().default([]),
  regionCode:       varchar("region_code", { length: 2 }).default("US"),
  durationSeconds:  integer("duration_seconds"),
  fileSizeBytes:    integer("file_size_bytes"),
  mimeType:         varchar("mime_type", { length: 64 }),
  contentHash:      text("content_hash"),             // SHA-256 of title+userId for dedup
  thumbnailUrl:     text("thumbnail_url"),
  moderationStatus: moderationStatusEnum("moderation_status").default("pending"),
  moderationScore:  integer("moderation_score").default(0), // 0-100, higher = riskier
  violationFlags:   violationTypeEnum("violation_flags").array().default([]),
  moderationNote:   text("moderation_note"),
  viewCount:        integer("view_count").default(0),
  likeCount:        integer("like_count").default(0),
  isPublic:         boolean("is_public").default(false),
  createdAt:        timestamp("created_at").defaultNow(),
  reviewedAt:       timestamp("reviewed_at"),
});

export const insertUgcVideoSchema = createInsertSchema(ugcVideos).omit({
  id: true, createdAt: true, reviewedAt: true,
});
export type InsertUgcVideo = z.infer<typeof insertUgcVideoSchema>;
export type UgcVideo = typeof ugcVideos.$inferSelect;

// ── live_sessions ─────────────────────────────────────────────────────────────
export const liveSessions = pgTable("live_sessions", {
  id:              text("id").primaryKey(),             // nanoid
  userId:          text("user_id").notNull(),
  title:           text("title").notNull(),
  description:     text("description").default(""),
  category:        text("category").default("general"),
  regionCode:      varchar("region_code", { length: 2 }).default("US"),
  isActive:        boolean("is_active").default(true),
  peakViewers:     integer("peak_viewers").default(0),
  totalGiftCoins:  integer("total_gift_coins").default(0),
  moderationScore: integer("moderation_score").default(0),
  wasTerminated:   boolean("was_terminated").default(false),
  terminationNote: text("termination_note"),
  startedAt:       timestamp("started_at").defaultNow(),
  endedAt:         timestamp("ended_at"),
});

export const insertLiveSessionSchema = createInsertSchema(liveSessions).omit({
  startedAt: true, endedAt: true,
});
export type InsertLiveSession = z.infer<typeof insertLiveSessionSchema>;
export type LiveSession = typeof liveSessions.$inferSelect;

// ── virtual_gifts ─────────────────────────────────────────────────────────────
export const virtualGifts = pgTable("virtual_gifts", {
  id:          serial("id").primaryKey(),
  sessionId:   text("session_id").notNull(),
  senderId:    text("sender_id").notNull(),
  senderName:  text("sender_name").default("Anonymous"),
  giftType:    giftTypeEnum("gift_type").notNull(),
  coinValue:   integer("coin_value").notNull(),
  message:     text("message"),
  sentAt:      timestamp("sent_at").defaultNow(),
});

export const insertVirtualGiftSchema = createInsertSchema(virtualGifts).omit({
  id: true, sentAt: true,
});
export type InsertVirtualGift = z.infer<typeof insertVirtualGiftSchema>;
export type VirtualGift = typeof virtualGifts.$inferSelect;

// ── banned_users ──────────────────────────────────────────────────────────────
export const bannedUsers = pgTable("banned_users", {
  id:            serial("id").primaryKey(),
  userId:        text("user_id").notNull().unique(),
  reason:        text("reason").notNull(),
  violationType: violationTypeEnum("violation_type"),
  strikeCount:   integer("strike_count").default(1),
  isPermanent:   boolean("is_permanent").default(false),
  bannedAt:      timestamp("banned_at").defaultNow(),
  expiresAt:     timestamp("expires_at"),
  bannedBy:      text("banned_by").default("ai_robot"),
  evidence:      jsonb("evidence"),
});

export const insertBannedUserSchema = createInsertSchema(bannedUsers).omit({
  id: true, bannedAt: true,
});
export type InsertBannedUser = z.infer<typeof insertBannedUserSchema>;
export type BannedUser = typeof bannedUsers.$inferSelect;

// ── moderation_events ─────────────────────────────────────────────────────────
export const moderationEvents = pgTable("moderation_events", {
  id:            serial("id").primaryKey(),
  targetType:    text("target_type").notNull(),        // "video" | "live_session" | "user"
  targetId:      text("target_id").notNull(),
  action:        text("action").notNull(),             // "approved" | "rejected" | "banned" | "warned"
  violationType: violationTypeEnum("violation_type"),
  score:         integer("score"),
  note:          text("note"),
  triggeredBy:   text("triggered_by").default("ai_robot"),
  createdAt:     timestamp("created_at").defaultNow(),
});

export type ModerationEvent = typeof moderationEvents.$inferSelect;
