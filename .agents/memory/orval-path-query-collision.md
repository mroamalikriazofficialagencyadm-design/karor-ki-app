---
name: Orval path+query param TS2308 collision
description: When an operation has both path params AND query params, Orval emits GetXxxParams in both api.ts (Zod) and types/ (TS interface), causing TS2308 in the api-zod barrel.
---

## Rule
Never define an OpenAPI operation that has both path params (`:videoId`) AND query params if the operation's Zod path-params schema would have the same name as the TS interface Orval auto-generates.

**Why:** Orval emits `GetXxxParams` as a Zod schema in `api.ts` for path params, AND emits a TypeScript interface also named `GetXxxParams` in `types/`. The `lib/api-zod` barrel re-exports both with `export *`, causing:
```
error TS2308: Module "./generated/api" has already exported a member named 'GetXxxParams'.
```

This happens specifically for operations that have **both** path AND query params (not path-only).

**How to apply:** If you need both path and query params (e.g. `/videos/{videoId}/related?regionCode=US`), restructure to use query params only: `/videos/related?videoId=xxx&regionCode=US`. This eliminates the path params Zod schema and the collision disappears.
