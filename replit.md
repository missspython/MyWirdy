# MyWirdy

A private, local-first Ramadan Quran companion for saving reading positions, audio bookmarks, daily page goals, and progress across all 114 Surahs.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/mywirdy/src/App.tsx` — single-page Ramadan Quran tracker (overview, 30-day prayer goal, daily log, milestones, 114-Surah reference table, and backup modal)
- `artifacts/mywirdy/src/lib/wirdy-data.ts` — local data types and progress calculations
- `artifacts/mywirdy/src/data/surahs.json` — bundled Surah metadata and Madinah Mushaf page ranges
- `artifacts/mywirdy/src/data/juzs.json` — bundled Juz boundaries for milestone calculations
- `artifacts/mywirdy/src/index.css` — app theme and responsive styles

## Architecture decisions

- Reading data stays in browser local storage; no account or server-side user data is required.
- Export and import use a versioned JSON backup so users can move their own data between browsers.
- All reading inputs share one Quran position. The current position drives the 604-page tally and sequential Surah progress; audio bookmarks remain separate.
- Quran.com chapter and Juz metadata is bundled locally so the app works without a Quran data request at runtime.

## Product

Users can save and revisit Mushaf positions, save separate YouTube and audio timestamps, follow a customizable 30-day plan, and review Surah progress, streaks, and earned Gems.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
