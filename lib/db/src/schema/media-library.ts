/**
 * Media Library — curated + bot-fetched global streaming content.
 *
 * Types: "movie" | "drama" | "clip" | "live"
 * Supports 195 countries via ISO 3166-1 alpha-2 country codes.
 * addedBy: "admin" | "bot:movie" | "bot:drama" | "bot:clip" | "bot:live" | "bot:tmdb"
 * source:  "pool" | "tmdb" | "admin"
 */
import {
  pgTable, text, serial, integer, boolean, timestamp, varchar, index,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const mediaLibrary = pgTable("media_library", {
  id:           serial("id").primaryKey(),
  title:        text("title").notNull(),
  type:         varchar("type", { length: 10 }).notNull(), // "movie"|"drama"|"clip"|"live"
  videoUrl:     text("video_url").notNull().unique(),
  country:      varchar("country", { length: 2 }).notNull(),
  language:     varchar("language", { length: 10 }).notNull(),
  thumbnailUrl: text("thumbnail_url"),
  description:  text("description"),
  year:         integer("year"),
  durationSecs: integer("duration_secs"),
  isActive:     boolean("is_active").default(true).notNull(),
  addedBy:      text("added_by").default("admin"),
  // Extended fields for TMDB aggregator & multi-language catalog
  genre:        text("genre"),              // comma-separated, e.g. "Action,Drama,Thriller"
  tmdbId:       integer("tmdb_id"),         // TMDB movie/TV id
  source:       text("source").default("pool"), // "pool" | "tmdb" | "admin"
  rating:        text("rating"),             // e.g. "8.2"
  posterPath:    text("poster_path"),        // TMDB poster path or full URL
  // Series / episode grouping
  seriesId:      text("series_id"),          // slug, e.g. "kabhi-main-kabhi-tum"
  episodeNumber: integer("episode_number"),  // 1, 2, 3 …
  seasonNumber:  integer("season_number"),   // 1, 2 … (null for single-season shows)
  // "standalone" = no series (movies, clips, archive films — always shown)
  // "pending"    = series found but incomplete (missing EP1, < 5 eps, or gaps)
  // "complete"   = series has EP1, ≥5 consecutive episodes — binge-ready
  seriesStatus:  text("series_status").default("standalone"),
  // Admin Spotlight — items pinned by admin appear at the top of the homepage
  isFeatured:    boolean("is_featured").default(false).notNull(),
  featuredOrder: integer("featured_order").default(0).notNull(),
  createdAt:     timestamp("created_at").defaultNow().notNull(),
  updatedAt:     timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  index("idx_ml_series_id").on(t.seriesId),
  index("idx_ml_series_ep").on(t.seriesId, t.seasonNumber, t.episodeNumber),
  index("idx_ml_series_status").on(t.seriesStatus),
  index("idx_ml_type_status").on(t.type, t.seriesStatus, t.isActive),
  // Browse queries: country-filtered listing (most common path)
  index("idx_ml_country_active").on(t.country, t.isActive),
  // Catalog queries: type + country + active compound (catalog.ts browse)
  index("idx_ml_type_country_active").on(t.type, t.country, t.isActive),
  // Pagination / recent-first ordering used on most list queries
  index("idx_ml_created_at").on(t.createdAt),
  // Genre browsing (catalog genre filter)
  index("idx_ml_genre").on(t.genre),
]);

export const MEDIA_TYPES = ["movie", "drama", "clip", "live"] as const;
export type MediaType = typeof MEDIA_TYPES[number];

export const insertMediaSchema = createInsertSchema(mediaLibrary, {
  type:     z.enum(MEDIA_TYPES),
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
