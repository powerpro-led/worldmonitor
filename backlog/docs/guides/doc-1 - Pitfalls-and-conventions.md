---
id: doc-1
title: Pitfalls and conventions
type: guide
created_date: '2026-12-18T12:35:00Z'
updated_date: '2026-12-18T12:38:00Z'
---
Things that get stepped on again. Each entry has the date it was learned. Every entry was checked against the code on 2026-12-18; anything that could not be checked was left out.

To change this doc: `backlog doc update doc-1 --content` replaces the whole content, so take the full text from `backlog doc view doc-1 --plain`, edit it, and write it all back.

## Install and runtime

- `postinstall` runs `patch-package`, which applies `patches/@nitric+sdk+1.4.2.patch`. `npm ci --ignore-scripts` (including `worktree:bootstrap:test-only`) skips it, and the Nitric SDK is broken until a normal install runs. (09)
- Nitric does not reload `.env`. Restart it after editing `.env`. (09)
- `.nitric/history-apis.json` grows without bound and slows the Nitric dashboard. Run `node scripts/clean-nitric-history.mjs` alongside `nitric start`. (09)
- `node --env-file` / `--env-file-if-exists` (used by `npm run local-sync` and the launchd agent from `scripts/install-local-sync-agent.sh`) does not expand `${VAR}` references. Write literal values. (09)
- Stop sidecars and local services by PID or port, never by process name. Other local sessions (and the wmtest account) run the same binaries and ports. Port 46123 may be held by another user's process. (09)

## Data and Redis

- Seeded Redis values are wrapped in a seed envelope. A handler that reads a seeded key must unwrap it with `server/_shared/seed-envelope.ts` (`stripSeedEnvelope`), or it serves the envelope as data. (09)
- Local dev shares one rate-limit bucket across all callers. Set `RATE_LIMIT_LOCAL_DEV=1` (read in `server/_shared/rate-limit.ts`) for local dev. (08)

## Testing

- The failure count of `npm run test:data` varies from run to run on an identical tree. Compare failing tests by name (stash and re-run) before blaming a change. (09)

## Supabase (local)

- Before running local `supabase db` commands, check `supabase status` and that the CLI is not linked to a remote project. It was once found linked to a real cloud project. (09)
