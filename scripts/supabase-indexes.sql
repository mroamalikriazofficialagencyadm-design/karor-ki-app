-- ============================================================
-- Supabase movies table — performance indexes for 100k+ rows
-- Run this in Supabase SQL Editor before bulk-inserting data.
-- All indexes use CONCURRENTLY so they don't lock the table.
-- ============================================================

-- 1. Enable pg_trgm extension for fast ILIKE / full-text search
--    (Required by the title trigram index below)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Primary browse sort (view_count DESC covers the default feed)
CREATE INDEX CONCURRENTLY IF NOT EXISTS movies_view_count_idx
  ON movies (view_count DESC);

-- 3. Time-based sort (for "latest" feed)
CREATE INDEX CONCURRENTLY IF NOT EXISTS movies_published_at_idx
  ON movies (published_at DESC);

-- 4. Single-column filter indexes
CREATE INDEX CONCURRENTLY IF NOT EXISTS movies_category_idx
  ON movies (category);

CREATE INDEX CONCURRENTLY IF NOT EXISTS movies_region_idx
  ON movies (region);

CREATE INDEX CONCURRENTLY IF NOT EXISTS movies_is_active_idx
  ON movies (is_active)
  WHERE is_active = true;

-- 5. Composite indexes — most common query patterns
--    (category + view_count covers the category tab browse)
CREATE INDEX CONCURRENTLY IF NOT EXISTS movies_cat_vc_idx
  ON movies (category, view_count DESC)
  WHERE is_active = true;

--    (region + view_count covers region-filtered browse)
CREATE INDEX CONCURRENTLY IF NOT EXISTS movies_region_vc_idx
  ON movies (region, view_count DESC)
  WHERE is_active = true;

--    (region + category + view_count covers the most specific filter combo)
CREATE INDEX CONCURRENTLY IF NOT EXISTS movies_region_cat_vc_idx
  ON movies (region, category, view_count DESC)
  WHERE is_active = true;

-- 6. Trigram index for fast ILIKE title search (powers /api/movies/search)
--    Without this, ILIKE on 100k rows does a full table scan.
CREATE INDEX CONCURRENTLY IF NOT EXISTS movies_title_trgm_idx
  ON movies USING gin (title gin_trgm_ops);

-- 7. Unique constraint on video_id (if not already created by setup SQL)
--    Prevents duplicates — the bulk upsert relies on this conflict target.
--    Skip if your setup SQL already adds: UNIQUE (video_id)
-- ALTER TABLE movies ADD CONSTRAINT movies_video_id_key UNIQUE (video_id);

-- ============================================================
-- Run ANALYZE after bulk-inserting a large batch so the query
-- planner picks up the new statistics immediately:
--   ANALYZE movies;
-- ============================================================
