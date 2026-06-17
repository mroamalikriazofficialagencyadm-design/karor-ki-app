---
name: LiveBot DELETE vs soft-delete
description: LiveBot must hard-DELETE previous live rows before re-inserting fresh ones, not soft-delete.
---

## Rule
`runLiveBot()` in `media-bot.ts` must use `db.delete(...)` (hard delete) before calling `insertBatch()`.

## Why
`generateLiveMatches()` produces URLs by combining a fixed base URL with a short suffix from `LIVE_SUFFIXES[]`. The suffix list is small and deterministic, so two consecutive bot runs produce **identical videoUrls**. The `insertBatch` function uses `ON CONFLICT DO NOTHING` on the `videoUrl` UNIQUE index. If the previous rows were only soft-deleted (`isActive = false`), they still hold the unique URL slots — every re-insert is silently dropped and `added` returns 0. After one bot cycle all live rows end up `is_active = false` with nothing new, and the catalog shows 0 live items.

## How to apply
Wherever `runLiveBot` soft-deletes live rows (via `db.update.set({ isActive: false })`), replace it with `db.delete(mediaLibrary).where(...)`. This frees the URL slots so the same suffixes can be re-inserted as fresh active rows.
