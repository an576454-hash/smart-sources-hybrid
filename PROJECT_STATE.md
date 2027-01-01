# Smart Sources Hybrid - state and handover (version 2, 2027-01-01)
Reference spec: SPEC.md (owner's Arabic specification). Do not change the design without the owner's approval.
Owner works from an iPhone only, free plans only, one step at a time, explain before doing.

## Live resources
- Worker: https://smart-sources-hybrid.an576454.workers.dev (cron */15, 3 sources max per tick)
- Supabase project: smart-sources-hybrid (ref ybsuwmlsqlvznmztocjd)
- Worker secrets present (values never stored in the repo): SUPABASE_URL, SUPABASE_SECRET_KEY, ADMIN_TOKEN

## Architecture
worker.js (API + cron) + dashboard.js -> Supabase REST (schema.sql). Apps use connector.js.

## API
- GET /health
- GET /v1/items?limit=&kind=&verified=1   header X-API-Key
- Admin (Bearer ADMIN_TOKEN): GET /admin/api/overview; POST /admin/api/sources;
  PATCH|DELETE /admin/api/sources/:id; POST .../:id/test|run; POST /admin/api/apps/:id/key

## Tested live on 2027-01-01
- Automatic update by cron (rates updated 22:00 Cairo)
- Dashboard login, Frankfurter connection test (9 items)
- Hearth app key; /v1/items returned Hearth rates (iPhone Shortcuts)
- 2 sources OK (Frankfurter rates, Open Trivia DB); 78 items; 0 errors

## Not tested yet
- /health, retry and backup source, source add/edit/delete, other admin actions, performance, security

## To review
- Frankfurter rate_date showed 2027-01-02 on 2027-01-01
- Supabase advisor: mutable search_path on engine_stats, cleanup_old, refresh_verification

## Not done yet
- Bank buy/sell prices (no verified free source)
- Sports source (TheSportsDB free key is development-only; disabled)
- Gulf (moqim) sources
- Second independent source per topic (needed for "corroborated")
- Search-engine discovery, Arabic trivia, economic news
- Keys for sportora, moqim, tahadi9; app integration (owner approval needed per app)

## Warnings
- The repo is public: never commit keys or tokens.
- A key shipped inside app HTML/JS is visible to users; the spec forbids exposing secrets.

## Next step
Upload this file to GitHub, then research sports and Gulf sources and their terms.
