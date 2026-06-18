#!/usr/bin/env python3
"""
YouTube → Supabase Video Fetcher  (v2 — with instant mock data mode)
=====================================================================

MODES
-----
Real fetch (default):
    python scripts/fetch-youtube.py
    Crawls 20 regions × 10 categories via YouTube Data API.
    Quota cost: ~200 units/run  (free tier = 10,000 units/day → ~50 runs/day).
    Produces ~10,000 unique videos per day of running.

Mock / seed mode (for instant UI testing — no API key needed):
    python scripts/fetch-youtube.py --mock 100000
    Generates N rows of realistic test data in batches of 1,000
    and inserts them directly into Supabase in seconds.
    Uses real YouTube thumbnails from a known-good video list so
    images load correctly.  Run this first, then run the real fetch
    to layer in live data.

Combined (mock + real in one shot):
    python scripts/fetch-youtube.py --mock 50000 --also-fetch

SETUP (one-time)
----------------
1. pip install requests
2. Supabase SQL → run scripts/supabase-movies-setup.sql
3. Set environment variables (or edit CONFIG below):
   YOUTUBE_API_KEY       — console.cloud.google.com  (free, 10k units/day)
   SUPABASE_URL          — https://<project>.supabase.co
   SUPABASE_SERVICE_KEY  — Supabase → Project Settings → API → service_role
                           (NOT the anon key — service role bypasses RLS for writes)

HOW MANY VIDEOS CAN I GET?
--------------------------
  Mode        | Rows / run   | Time     | API cost
  ------------|--------------|----------|---------
  --mock 1M   | 1,000,000    | ~3 min   | none
  real fetch  | ~10,000      | ~2 min   | 200 units
  daily cron  | +10,000/day  | ongoing  | within free tier
  quota raise | unlimited    | varies   | request at console.cloud.google.com
"""

from __future__ import annotations
import argparse
import os
import random
import sys
import time
from typing import Generator

import requests

# ── CONFIG ────────────────────────────────────────────────────────────────────

YOUTUBE_API_KEY      = os.getenv("YOUTUBE_API_KEY",      "")
SUPABASE_URL         = os.getenv("SUPABASE_URL",         "https://mtelhoriukwowyfqrduv.supabase.co")
SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_KEY", "")

BATCH_SIZE  = 1_000   # Supabase REST rows per POST (safe limit ~2,000)
SLEEP_REAL  = 0.4     # Seconds between YouTube API calls
PAGE_SIZE   = 50      # Max per YouTube videos.list call

# YouTube regions to crawl
REGIONS = [
    "US", "PK", "IN", "GB", "AE", "SA", "EG",
    "NG", "BD", "TR", "ID", "BR", "MX", "PH",
    "ZA", "KE", "GH", "IQ", "MA", "TH",
]

# YouTube category IDs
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

# ── Real popular YouTube IDs — used for thumbnail rotation in mock mode ───────
# These IDs are from consistently-popular, safe, non-expiring videos.
# Thumbnails are served from i.ytimg.com CDN (no API key needed).
REAL_IDS_FOR_THUMBS = [
    "dQw4w9WgXcQ","jNQXAC9IVRw","9bZkp7q19f0","kJQP7kiw5Fk","OPf0YbXqDm0",
    "2vjPBrBU-TM","CevxZvSJLk8","KQ6zr6kCPj8","pRpeEdMmmQ0","YQHsXMglC9A",
    "IcrbM1l_BoI","hT_nvWreIhg","60ItHLz5WEA","gCYcHz2k5x0","3JZ_D3ELwOQ",
    "nfWlot6h_JM","kHSo4tnHAoY","fRh_vgS2dFE","450p7goxZqg","RgKAFK5djSk",
    "lp-EO5I60KA","QcIy9NiNbmo","wyx6JDQCslE","LDZX4ooRsWs","XqZsoesa55w",
    "e-ORhEE9VVg","pAgnJDJN4VA","oq2-cJJBmek","mWRsgZuwf_8","JGwWNGJdvx8",
    "JRfuAukYTKg","0KSOMA3QBU0","pUyMDDhEPAM","BQ0mxQoiUVg","7PCkvCPvDXk",
    "2Vv-BfVoq4g","hKRUPYrAQoE","nSDgHBxUbVQ","r4OiKT4qI6g","_OBlgSz8sSM",
    "NUsoVlDFqZg","dlB0d4qRFpk","vWRPnBMnFpk","u0QZlM_YFgk","tQiy8NWIERQ",
    "09R8_2nJtjg","Ct6BUPvE2sM","h_D3VFfhvs4","IJEuiF-jQCI","1G4isv_Fylg",
    "7wtfhZwyrcc","Q8Tiz6INF7U","G7KNmW9a75Y","BMsuVoBqK9Y","TgbM1G6NArQ",
    "Wv1rByMBbLU","V1bFr2SWP1I","3nQNiWdeH2Q","bx1Bh8ZvH84","A-hX8XTed1o",
    "xpVfcZ0ZcFM","KkGVmN68ByU","09yjNs_HJFI","Uq9gPaIzbe8","q0ggFcYcQEo",
    "KQ6zr6kCPj8","tDexBj46oNI","vgk-lA12FBk","n1WpP7iowLc","8UVNT4wvIGY",
    "CmPA5oQhkjk","GaoLU6zKaws","GaC_m6VCAtY","D9ioyEvdggk","d020hcWpnEA",
    "vqgSWSMFp5s","LsoLEjrDogU","SuonyR6TZMM","fLexgOxsZu0","lHCtp4vPmMc",
    "3GwjfUFyY6M","V_UnZbA0Ric","7wEhRgZtZf8","e-ORhEE9VVg","K_My9qm3kRY",
    "lJqbaGloVBg","CdqoNKCCt7A","SuonyR6TZMM","ALILG3Txkjs","qv2tgMKNX2g",
    "dX3k_QDnzHE","0vrd8DRMFIY","gk6iSe9wYSo","yHBUGCqDFPY","iVixiaDlSHw",
]

# Mock titles — mix of realistic content types
TITLE_TEMPLATES = [
    "{adj} Music Video 2024 | Official",
    "Best of {genre} — Top Hits Compilation",
    "{country} Trending Now | {genre}",
    "How to {action} — Step by Step Tutorial",
    "{adj} Documentary: The Story of {topic}",
    "Live Concert: {genre} Night",
    "{sport} Highlights — Greatest Moments",
    "Breaking News: {topic} Update",
    "{adj} Comedy Sketch | Funny Moments",
    "Travel Vlog: {country} Adventure",
    "{genre} Classics: All Time Favourites",
    "Tech Review: Latest {topic} 2024",
    "Morning Routine | {adj} Lifestyle",
    "Street Food Tour: Best of {country}",
    "{genre} Beats — 1 Hour Non-Stop",
    "Education Series: Understanding {topic}",
    "Top 10 {topic} You Need to Know",
    "{country} Culture Explained",
    "Viral {genre} Compilation 2024",
    "{adj} Short Film — Award Winning",
]
ADJS      = ["Amazing","Ultimate","Epic","Best","Top","Viral","Trending","Popular","Must-See","Incredible"]
GENRES    = ["Music","Drama","Comedy","Action","Romance","Documentary","Animation","Thriller","Sports","News"]
COUNTRIES = ["Pakistan","India","USA","UK","Egypt","Nigeria","Turkey","Bangladesh","Indonesia","Brazil","Saudi Arabia","UAE"]
TOPICS    = ["AI","Climate","Football","Cricket","Elections","Finance","Health","Technology","Science","Culture"]
ACTIONS   = ["cook biryani","edit video","learn guitar","code an app","start a business","lose weight","speak English"]
SPORTS    = ["Cricket","Football","Basketball","Tennis","Boxing","Wrestling","Hockey","Athletics"]

def make_title(i: int) -> str:
    template = TITLE_TEMPLATES[i % len(TITLE_TEMPLATES)]
    return template.format(
        adj=ADJS[i % len(ADJS)],
        genre=GENRES[(i * 3) % len(GENRES)],
        country=COUNTRIES[(i * 7) % len(COUNTRIES)],
        topic=TOPICS[(i * 11) % len(TOPICS)],
        action=ACTIONS[(i * 5) % len(ACTIONS)],
        sport=SPORTS[(i * 13) % len(SPORTS)],
    )

def mock_row(i: int) -> dict:
    vid_id = f"mock_{i:08d}"
    thumb_id = REAL_IDS_FOR_THUMBS[i % len(REAL_IDS_FOR_THUMBS)]
    cat_keys = list(CATEGORIES.keys())
    return {
        "video_id":      vid_id,
        "title":         make_title(i),
        "description":   f"Mock video #{i:,} — generated for UI testing",
        "thumbnail_url": f"https://i.ytimg.com/vi/{thumb_id}/hqdefault.jpg",
        "channel_title": f"Channel {(i // 20) + 1}",
        "category":      cat_keys[i % len(cat_keys)],
        "region":        REGIONS[i % len(REGIONS)],
        "view_count":    random.randint(1_000, 50_000_000),
        "published_at":  None,
        "is_active":     True,
    }

def batched(n: int, size: int) -> Generator[tuple[int, int], None, None]:
    start = 0
    while start < n:
        yield start, min(start + size, n)
        start += size

# ── Supabase helpers ──────────────────────────────────────────────────────────

def sb_headers() -> dict:
    return {
        "apikey":        SUPABASE_SERVICE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
        "Content-Type":  "application/json",
        "Prefer":        "resolution=ignore-duplicates",  # skip existing video_ids
    }

def supabase_upsert(rows: list[dict]) -> int:
    r = requests.post(
        f"{SUPABASE_URL}/rest/v1/movies",
        json=rows,
        headers=sb_headers(),
        timeout=60,
    )
    if not r.ok:
        raise RuntimeError(f"Supabase {r.status_code}: {r.text[:200]}")
    return len(rows)

def supabase_count() -> int:
    r = requests.get(
        f"{SUPABASE_URL}/rest/v1/movies",
        headers={**sb_headers(), "Prefer": "count=exact"},
        params={"select": "id", "limit": "1"},
        timeout=15,
    )
    return int(r.headers.get("content-range", "0/0").split("/")[-1] or 0)

# ── Mock data mode ────────────────────────────────────────────────────────────

def run_mock(n: int) -> None:
    print(f"🧪 Mock mode: generating {n:,} test rows in batches of {BATCH_SIZE:,}")
    print(f"   Real YouTube thumbnails rotate across {len(REAL_IDS_FOR_THUMBS)} known video IDs\n")
    total   = 0
    t_start = time.time()

    for lo, hi in batched(n, BATCH_SIZE):
        rows   = [mock_row(lo + j) for j in range(hi - lo)]
        pushed = supabase_upsert(rows)
        total += pushed
        pct    = total / n * 100
        elapsed = time.time() - t_start
        rate   = total / elapsed if elapsed > 0 else 0
        eta    = (n - total) / rate if rate > 0 else 0
        print(
            f"  ✓ {total:>10,} / {n:,}  ({pct:5.1f}%)"
            f"  {rate:,.0f} rows/s"
            f"  ETA {eta:.0f}s   ",
            end="\r",
        )

    elapsed = time.time() - t_start
    print(f"\n\n✅ Mock done! {total:,} rows in {elapsed:.1f}s  ({total/elapsed:,.0f} rows/s)")

# ── Real YouTube fetch mode ───────────────────────────────────────────────────

def yt_trending(region: str, cat_id: str) -> list[dict]:
    r = requests.get(
        "https://www.googleapis.com/youtube/v3/videos",
        params={
            "part":            "snippet,statistics",
            "chart":           "mostPopular",
            "regionCode":      region,
            "videoCategoryId": cat_id,
            "maxResults":      PAGE_SIZE,
            "key":             YOUTUBE_API_KEY,
        },
        timeout=15,
    )
    r.raise_for_status()
    return r.json().get("items", [])

def yt_item_to_row(v: dict, cat_id: str, region: str) -> dict:
    sn    = v.get("snippet", {})
    st    = v.get("statistics", {})
    thumbs = sn.get("thumbnails", {})
    thumb  = (
        thumbs.get("maxres", {}).get("url") or
        thumbs.get("high",   {}).get("url") or
        thumbs.get("medium", {}).get("url") or
        thumbs.get("default",{}).get("url")
    )
    return {
        "video_id":      v["id"],
        "title":         sn.get("title", "")[:300],
        "description":   (sn.get("description") or "")[:500],
        "thumbnail_url": thumb,
        "channel_title": sn.get("channelTitle", "")[:200],
        "category":      cat_id,
        "region":        region,
        "view_count":    int(st.get("viewCount") or 0),
        "published_at":  sn.get("publishedAt"),
        "is_active":     True,
    }

def run_real_fetch() -> None:
    combos = len(REGIONS) * len(CATEGORIES)
    total  = 0
    done   = 0
    print(f"🚀 Real fetch: {len(REGIONS)} regions × {len(CATEGORIES)} categories = {combos} calls\n")

    pending: list[dict] = []

    for region in REGIONS:
        for cat_id, cat_name in CATEGORIES.items():
            done += 1
            try:
                items = yt_trending(region, cat_id)
                rows  = [yt_item_to_row(v, cat_id, region) for v in items]
                pending.extend(rows)

                # Flush once we have a full batch
                if len(pending) >= BATCH_SIZE:
                    pushed = supabase_upsert(pending[:BATCH_SIZE])
                    total += pushed
                    pending = pending[BATCH_SIZE:]

                print(f"  ✓ [{done:3d}/{combos}] {region}/{cat_name}: {len(rows)} videos  (total so far: {total:,})")
            except Exception as e:
                print(f"  ✗ [{done:3d}/{combos}] {region}/{cat_name}: {e}")
            time.sleep(SLEEP_REAL)

    # Flush remainder
    if pending:
        total += supabase_upsert(pending)

    print(f"\n✅ Real fetch done! {total:,} videos pushed to Supabase.")

# ── Entry point ───────────────────────────────────────────────────────────────

def main() -> None:
    ap = argparse.ArgumentParser(description="YouTube → Supabase video fetcher")
    ap.add_argument("--mock",        type=int, default=0,     metavar="N",
                    help="Generate N mock rows instantly (no API key needed)")
    ap.add_argument("--also-fetch",  action="store_true",
                    help="Run real YouTube fetch after --mock completes")
    args = ap.parse_args()

    # Validate Supabase
    if not SUPABASE_SERVICE_KEY:
        print("❌  Set SUPABASE_SERVICE_KEY env var first")
        print("   Supabase → Project Settings → API → service_role key")
        sys.exit(1)

    before = supabase_count()
    print(f"📊 Current rows in movies table: {before:,}\n")

    if args.mock > 0:
        run_mock(args.mock)
        if not args.also_fetch:
            after = supabase_count()
            print(f"📊 Rows now: {after:,}  (added ~{max(0, after - before):,})")
            return

    # Real fetch
    if not YOUTUBE_API_KEY:
        print("❌  Set YOUTUBE_API_KEY env var to run real fetch")
        print("   Get a free key at console.cloud.google.com")
        sys.exit(1)

    run_real_fetch()
    after = supabase_count()
    print(f"📊 Rows now: {after:,}  (added ~{max(0, after - before):,})")


if __name__ == "__main__":
    main()
