#!/usr/bin/env python3
"""
YouTube → Supabase Video Fetcher
Fetches trending videos from YouTube Data API v3 and pushes them into
your Supabase `movies` table.

SETUP (one-time):
  1. pip install requests
  2. Go to Supabase → SQL Editor → run the SQL in scripts/supabase-movies-setup.sql
  3. Set environment variables (or edit the CONFIG section below):
       YOUTUBE_API_KEY       — get free at console.cloud.google.com (10,000 units/day)
       SUPABASE_URL          — https://mtelhoriukwowyfqrduv.supabase.co
       SUPABASE_SERVICE_KEY  — Supabase → Project Settings → API → service_role key
                               (NOT the anon key — service key bypasses RLS for writes)

RUN:
  python scripts/fetch-youtube.py

SCHEDULE (cron — runs every 6 hours):
  0 */6 * * * cd /path/to/project && python scripts/fetch-youtube.py >> fetch.log 2>&1
"""

import os
import sys
import time
import requests

# ── CONFIG ────────────────────────────────────────────────────────────────────
YOUTUBE_API_KEY     = os.getenv("YOUTUBE_API_KEY",    "YOUR_YOUTUBE_API_KEY_HERE")
SUPABASE_URL        = os.getenv("SUPABASE_URL",       "https://mtelhoriukwowyfqrduv.supabase.co")
SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_KEY", "YOUR_SERVICE_ROLE_KEY_HERE")

PAGE_SIZE   = 50   # Max per YouTube API call (max 50)
SLEEP_MS    = 0.4  # Seconds between API calls — stays within free quota

# YouTube video category IDs
CATEGORIES = {
    "1":  "Film & Animation",
    "10": "Music",
    "17": "Sports",
    "20": "Gaming",
    "22": "People & Blogs",
    "23": "Comedy",
    "24": "Entertainment",
    "25": "News & Politics",
    "27": "Education",
    "28": "Science & Technology",
}

# Regions to crawl — covers 195 countries worth of content
REGIONS = [
    "US", "PK", "IN", "GB", "AE", "SA", "EG",
    "NG", "BD", "TR", "ID", "BR", "MX", "PH",
    "ZA", "KE", "GH", "IQ", "MA", "TH",
]

# ── YouTube API ───────────────────────────────────────────────────────────────

def fetch_trending(region: str, category_id: str) -> list[dict]:
    """Fetch trending videos for one region + category combination."""
    params = {
        "part":           "snippet,statistics",
        "chart":          "mostPopular",
        "regionCode":     region,
        "videoCategoryId": category_id,
        "maxResults":     PAGE_SIZE,
        "key":            YOUTUBE_API_KEY,
    }
    try:
        r = requests.get(
            "https://www.googleapis.com/youtube/v3/videos",
            params=params,
            timeout=15,
        )
        r.raise_for_status()
        return r.json().get("items", [])
    except Exception as e:
        print(f"  ⚠ YouTube API error ({region}/{category_id}): {e}")
        return []


# ── Supabase REST ─────────────────────────────────────────────────────────────

def push_to_supabase(videos: list[dict], category_id: str, region: str) -> int:
    """Upsert a batch of videos into Supabase movies table."""
    if not videos:
        return 0

    rows = []
    for v in videos:
        snippet  = v.get("snippet", {})
        stats    = v.get("statistics", {})
        thumbs   = snippet.get("thumbnails", {})
        thumb_url = (
            thumbs.get("maxres", {}).get("url") or
            thumbs.get("high",   {}).get("url") or
            thumbs.get("medium", {}).get("url") or
            thumbs.get("default",{}).get("url")
        )
        rows.append({
            "video_id":      v["id"],
            "title":         snippet.get("title", "")[:300],
            "description":   (snippet.get("description") or "")[:500],
            "thumbnail_url": thumb_url,
            "channel_title": snippet.get("channelTitle", "")[:200],
            "category":      category_id,
            "region":        region,
            "view_count":    int(stats.get("viewCount", 0) or 0),
            "published_at":  snippet.get("publishedAt"),
            "is_active":     True,
        })

    headers = {
        "apikey":        SUPABASE_SERVICE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
        "Content-Type":  "application/json",
        # ON CONFLICT (video_id) DO UPDATE — keeps view_count fresh
        "Prefer":        "resolution=merge-duplicates",
    }
    try:
        r = requests.post(
            f"{SUPABASE_URL}/rest/v1/movies",
            json=rows,
            headers=headers,
            timeout=30,
        )
        r.raise_for_status()
        return len(rows)
    except Exception as e:
        print(f"  ⚠ Supabase push error: {e}")
        return 0


# ── Main ─────────────────────────────────────────────────────────────────────

def main():
    if YOUTUBE_API_KEY == "YOUR_YOUTUBE_API_KEY_HERE":
        print("❌ Set YOUTUBE_API_KEY first — get one free at console.cloud.google.com")
        sys.exit(1)
    if SUPABASE_SERVICE_KEY == "YOUR_SERVICE_ROLE_KEY_HERE":
        print("❌ Set SUPABASE_SERVICE_KEY — find it in Supabase → Project Settings → API")
        sys.exit(1)

    total  = 0
    errors = 0
    combos = len(REGIONS) * len(CATEGORIES)
    done   = 0

    print(f"🚀 Starting fetch — {len(REGIONS)} regions × {len(CATEGORIES)} categories = {combos} calls")
    print(f"   Estimated time: ~{combos * SLEEP_MS / 60:.1f} min at {SLEEP_MS}s interval\n")

    for region in REGIONS:
        for cat_id, cat_name in CATEGORIES.items():
            done += 1
            videos  = fetch_trending(region, cat_id)
            pushed  = push_to_supabase(videos, cat_id, region)
            total  += pushed
            status  = "✓" if pushed else "–"
            print(f"  {status} [{done:3d}/{combos}] {region}/{cat_name}: +{pushed}")
            if not pushed and videos:
                errors += 1
            time.sleep(SLEEP_MS)

    print(f"\n✅ Done!  {total:,} videos pushed  |  {errors} errors")
    print(f"   Open your app → Movies page to see the results.")


if __name__ == "__main__":
    main()
