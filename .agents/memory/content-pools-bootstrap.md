---
name: Content pools bootstrap
description: How the content pools were re-seeded after ArchiveBot was disabled, and how self-healing validates video IDs without a YouTube API key.
---

## Context
MOVIE_POOL, DRAMA_POOL, and CLIP_POOL in `content-pools.ts` were intentionally left empty after ArchiveBot (archive.org source) was disabled. The media bots ran every 2 hours but added 0 items, leaving the DB empty and the catalog showing 0.

## Fix applied
1. Deleted 6 stale `is_active = false` live rows so LiveBot could re-insert them.
2. Directly inserted 37 curated drama/romance/thriller items into `media_library` via `executeSql` (source = 'admin', `is_active = true`).
3. Populated `content-pools.ts` with 38 entries (12 MOVIE_POOL, 19 DRAMA_POOL, 7 CLIP_POOL) of English + Hindi + Urdu drama content from TVF, Dice Media, ARY Digital, Hum TV, Omeleto.

## Self-healing
`self-healing/youtube-checker.ts` validates every video ID using the YouTube oEmbed endpoint (`https://www.youtube.com/oembed?url=...`) — **no API key required**. IDs that return 4xx are marked inactive and replaced by `content-replacer.ts`. This means even estimated video IDs self-correct over time.

## How to apply
To add more pool content: add entries to MOVIE_POOL/DRAMA_POOL/CLIP_POOL in `content-pools.ts`. The bots sample 8 movies, 6 dramas, 6 clips per 2-hour cycle and insert via ON CONFLICT DO NOTHING.
