-- ── Supabase movies table setup ──────────────────────────────────────────────
-- Run this once in: Supabase → SQL Editor → New query → Run
--
-- This table holds YouTube video metadata fetched by scripts/fetch-youtube.py.
-- Supports millions of rows with fast pagination via indexed ordering.

CREATE TABLE IF NOT EXISTS movies (
  id            bigserial        PRIMARY KEY,
  video_id      text             NOT NULL UNIQUE,   -- YouTube video ID (e.g. "dQw4w9WgXcQ")
  title         text             NOT NULL,
  description   text,
  thumbnail_url text,
  channel_title text,
  category      text             DEFAULT 'trending', -- YouTube category ID
  region        text             DEFAULT 'US',       -- ISO 3166-1 alpha-2
  view_count    bigint           DEFAULT 0,
  published_at  timestamptz,
  fetched_at    timestamptz      DEFAULT now(),
  is_active     boolean          DEFAULT true
);

-- ── Indexes for fast pagination + filtering ──────────────────────────────────
CREATE INDEX IF NOT EXISTS movies_view_count_idx  ON movies(view_count DESC);
CREATE INDEX IF NOT EXISTS movies_fetched_at_idx  ON movies(fetched_at DESC);
CREATE INDEX IF NOT EXISTS movies_category_idx    ON movies(category);
CREATE INDEX IF NOT EXISTS movies_region_idx      ON movies(region);
CREATE INDEX IF NOT EXISTS movies_active_idx      ON movies(is_active) WHERE is_active = true;

-- Full-text search index (powers title search in the app)
CREATE INDEX IF NOT EXISTS movies_title_search_idx
  ON movies USING gin(to_tsvector('english', title));

-- ── Row Level Security ───────────────────────────────────────────────────────
-- Allow public read (app uses anon key to SELECT).
-- Writes require service_role key (used in Python fetcher).
ALTER TABLE movies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read"  ON movies;
CREATE POLICY "Public read"  ON movies FOR SELECT USING (is_active = true);

-- ── Done ─────────────────────────────────────────────────────────────────────
-- After running this SQL:
--   1. Add YOUTUBE_API_KEY to Replit Secrets
--   2. Add SUPABASE_SERVICE_KEY to Replit Secrets (Project Settings → API → service_role)
--   3. Run: python scripts/fetch-youtube.py
