# Smart Sources Hybrid - state and handover (version 1, 2026-12-30)
Reference spec: the owner's Arabic specification (keep it in the repo as SPEC.md). Do not change the design without the owner's approval.

## Architecture
Cloudflare Worker (worker.js): API + dashboard (dashboard.js) + one cron every 15 min (max 3 due sources per tick)
-> Supabase Postgres via REST (schema.sql). Apps use connector.js. Flat files so they can be uploaded from an iPhone.

## Database
apps (id, category, key_hash) | sources (registry) | items (normalized data) | runs (log)

## API
- GET /health
- GET /v1/items?limit=&kind=&verified=1   header X-API-Key (returns only that app's category)
- Admin, header Authorization: Bearer ADMIN_TOKEN
  - GET /admin/api/overview
  - POST /admin/api/sources ; PATCH|DELETE /admin/api/sources/:id
  - POST /admin/api/sources/:id/test | /run
  - POST /admin/api/apps/:id/key

## Free limits to respect (check again before relying on them)
Workers Free: 100k requests/day, 10 ms CPU per invocation, 50 subrequests, 5 cron triggers per account.

## Status
Tested offline only (mocked sources and database; SQL on local Postgres 16). NOT yet tested on Cloudflare, Supabase or live sources.

## Not done yet
- Bank buy/sell prices: no verified free source.
- Sports production source: TheSportsDB free key is development-only. Sports news RSS: none verified.
- Gulf (moqim) sources: none verified.
- Search-engine discovery of new sources.
- Second independent source per topic (needed before anything shows as "corroborated").
- Arabic trivia source.
- Economic news, app integration, live performance and security testing.
