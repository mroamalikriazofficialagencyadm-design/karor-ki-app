/**
 * Media Library — Admin-curated global streaming content.
 *
 * Stores movies, dramas, and short clips submitted via the admin panel.
 * Separate from the auto-fetched content_channels / content_movies tables.
 * Supports 195 countries via ISO 3166-1 alpha-2 country codes.
 */
import {
  pgTable, text, serial, integer, boolean, timestamp, varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const mediaLibrary = pgTable("media_library", {
  id:           serial("id").primaryKey(),
  title:        text("title").notNull(),
  type:         varchar("type", { length: 10 }).notNull(), // "movie" | "drama" | "clip"
  videoUrl:     text("video_url").notNull(),
  country:      varchar("country", { length: 2 }).notNull(),  // ISO 3166-1 alpha-2
  language:     varchar("language", { length: 10 }).notNull(), // ISO 639-1
  thumbnailUrl: text("thumbnail_url"),
  description:  text("description"),
  year:         integer("year"),
  durationSecs: integer("duration_secs"),
  isActive:     boolean("is_active").default(true).notNull(),
  addedBy:      text("added_by").default("admin"),
  createdAt:    timestamp("created_at").defaultNow().notNull(),
  updatedAt:    timestamp("updated_at").defaultNow().notNull(),
});

export const insertMediaSchema = createInsertSchema(mediaLibrary, {
  type:     z.enum(["movie", "drama", "clip"]),
  videoUrl: z.string().url(),
  country:  z.string().length(2),
  language: z.string().min(2).max(10),
  year:     z.number().int().min(1888).max(2100).optional(),
}).omit({ id: true, createdAt: true, updatedAt: true });

export const updateMediaSchema = insertMediaSchema.partial();
export const selectMediaSchema = createSelectSchema(mediaLibrary);

export type InsertMedia = z.infer<typeof insertMediaSchema>;
export type UpdateMedia = z.infer<typeof updateMediaSchema>;
export type MediaItem   = typeof mediaLibrary.$inferSelect;
