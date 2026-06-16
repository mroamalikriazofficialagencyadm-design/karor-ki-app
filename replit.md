# Karor Ki App

A global safe video & movie streaming platform that auto-adapts to each user's country and language, serving content from 195 nations via YouTube Data API v3 with a strict NSFW filter and serverless caching layer.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/karor-app run dev` — run the frontend (port 20769)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Required env: `DATABASE_URL` — Postgres connection string
- Required env: `YOUTUBE_API_KEY` — YouTube Data API v3 key (get free at console.cloud.google.com)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)
- Frontend: React + Vite, TailwindCSS, shadcn/ui, Framer Motion, TanStack Query

## Where things live

- `lib/api-spec/openapi.yaml` — API contract (source of truth)
- `lib/api-client-react/src/generated/` — React Query hooks (auto-generated)
- `lib/api-zod/src/generated/` — Zod validation schemas (auto-generated)
- `artifacts/api-server/src/routes/` — Express route handlers
- `artifacts/api-server/src/lib/youtube.ts` — YouTube Data API v3 service with caching
- `artifacts/api-server/src/lib/nsfw-filter.ts` — NSFW keyword + category blacklist
- `artifacts/api-server/src/lib/geo.ts` — IP geolocation (ip-api.com, no key needed)
- `artifacts/api-server/src/lib/cache.ts` — In-memory TTL cache
- `artifacts/karor-app/src/` — React frontend
- `artifacts/karor-app/src/pages/` — Page components

## Architecture decisions

- YouTube iFrame API embed with `controls=0&rel=0&modestbranding=1` hides YouTube branding; a transparent overlay `div` prevents click-through to YouTube.com
- IP geolocation via ip-api.com (free, no API key) to auto-detect country + language for regionalized content
- All YouTube Data API calls include `safeSearch=strict`; a keyword + category blacklist (`nsfw-filter.ts`) runs on every video item before it reaches the client
- In-memory TTL cache (no Redis) with 5-min feed TTL, 30-min video detail TTL, 1-hr categories TTL — keeps YouTube API quota usage low
- YouTube's `/videos/related` workaround: related videos use a search-by-title query since the relatedToVideoId parameter was deprecated; uses query params instead of path params to avoid Orval TS2308 collision

## Product

- Home page with hero banner + category tabs: Trending, Movies, Reels, Live
- Auto-detected region badge in header (flag + country name) powered by IP geolocation
- Video player page with safe YouTube iFrame (no YouTube controls, transparent overlay, no redirect)
- Search page with region-aware, NSFW-filtered results
- Category browse page per region
- 195 countries supported via regionCode + language code auto-mapping

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- After any OpenAPI spec change, always run `pnpm --filter @workspace/api-spec run codegen`
- Do NOT name OpenAPI body schemas `<OperationIdPascal>Body` — causes TS2308 collision in api-zod barrel
- Operations with BOTH path params AND query params cause `GetXxxParams` collision in Orval — restructure to use query params only (e.g. `/videos/related?videoId=xxx` not `/videos/{videoId}/related`)
- YouTube `relatedToVideoId` search parameter is deprecated; use title-based search instead
- Node 24 has native `fetch` — no need to install node-fetch or undici

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
