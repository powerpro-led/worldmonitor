/**
 * worldmonitor's Nitric scheduler entrypoint (Cloud Run, matched by
 * nitric.yaml's `services: - match: gcp/scheduler/main.ts`).
 *
 * Registers one Nitric `schedule()` per genuinely periodic entry in
 * scripts/railway-services.json's `deployMode: "nixpacks-*"` list (the 5
 * `dockerfile` entries are long-running processes, wired directly as their
 * own Cloud Run services in root nitric.yaml, not here). Driven off that JSON
 * file rather than hand-listing blocks, so this stays in sync with whatever
 * Railway's own registry says without a second source of truth.
 *
 * Each handler spawns the EXISTING script unchanged via child_process — not
 * an in-process import — because scripts/_seed-utils.mjs's `runSeed()` calls
 * `process.exit()` on completion, which would kill this entire long-lived
 * Cloud Run container if imported directly. This mirrors how Railway already
 * runs each one as its own process.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * Cadences (2026-08-06): real per-script cadences, not the earlier
 * `DEFAULT_SCAFFOLD_RATE` placeholder. Sourced from, in priority order:
 *   1. An exact cron expression already documented in
 *      docs/railway-seed-consolidation-runbook.md (bundle services) or a
 *      script's own header docblock (e.g. seed-bundle-regional.mjs).
 *   2. A plain interval confirmed by the script's own code — most reliably
 *      the "`N`× the cron interval" TTL comments load-bearing seed scripts
 *      carry (e.g. seed-forecasts.mjs: "TTL 6h — 6x the 1h cron interval").
 *   3. The runbook's "inferred cadence" table (`seed-*` entries added after
 *      the 2026-04-10 snapshot) — the runbook itself flags these as
 *      TTL-inferred, not confirmed against live Railway config.
 * Two entries (marked below) have NO cron source anywhere in the repo —
 * flagged with an explicit comment rather than silently guessed, per this
 * file's existing discipline. Confirm both against the Railway dashboard
 * before a real deploy.
 * ─────────────────────────────────────────────────────────────────────────
 * Three nixpacks entries are NOT scheduled here despite matching
 * `deployMode: "nixpacks-*"` — discovered while doing this cadence pass, not
 * present in the original scaffold's assumption that all nixpacks entries
 * are one-off crons:
 *   - `process-simulation-tasks.mjs` / `process-deep-forecast-tasks.mjs` —
 *     both default to an infinite `for (;;) { ...; if (once) return; await
 *     sleep(POLL_INTERVAL_MS); }` loop (scripts/seed-forecasts.mjs
 *     `runSimulationWorker`/`runDeepForecastWorker`) unless invoked with
 *     `--once`. The runbook's own "Long-running services (4)" table lists
 *     `simulation-worker`/`deep-forecast-worker` as always-on Railway
 *     services, not crons — the registry's nixpacks/dockerfile split doesn't
 *     track long-running-vs-periodic the way this file originally assumed.
 *   - `scenario-worker.mjs` — its own header says so directly: "Railway
 *     config: cronSchedule: <none> (always-on long-running process)". It
 *     blocks on Redis `BLMOVE` waiting for queue items.
 *   Registering any of these three via `schedule().every()`/`.cron()` would
 *   spawn a child process that never exits, permanently hanging that
 *   invocation's handler (and, depending on Cloud Run concurrency, every
 *   invocation sharing the instance). See
 *   docs/architecture/nitric-gcp-scaffold.md's "Next steps" — these three
 *   need real long-running Cloud Run service wiring (new Dockerfiles), the
 *   same treatment as the existing 5 `dockerfile`-mode services, not a
 *   schedule.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * `centralized` entries (2026-09-15, backlog doc-5 (was CROSS_ORG_SHARED_DATA_PROPOSAL.md)
 * session 3): this same file also serves as the `data-shared` deploy's own
 * scheduler (nitric.data-shared.yaml + deploy/shared/data-shared.yml +
 * .github/workflows/deploy-data-shared.yml), not a separate implementation.
 * A railway-services.json entry flagged `"centralized": true` runs on the
 * `data-shared` deploy INSTEAD OF every org's own deploy — one script
 * registry, filtered by context, rather than two registries that could
 * drift apart. `DATA_SHARED_SCHEDULER=true` (set only in the `data-shared`
 * GH Environment) selects which half of the filter applies:
 *   - unset (every per-org deploy): centralized entries are skipped.
 *   - `true` (the data-shared deploy only): ONLY centralized entries run.
 * Pilot: `seed-comtrade-bilateral-hs4` (session 3). Its own CADENCES entry
 * below is unchanged — the flag decides WHERE it runs, not how often.
 * scripts/sync-shared-results.mjs (itself NOT centralized — it runs
 * per-org, like sync-ais-results.mjs) bridges its output back into each
 * org's own Upstash.
 * ─────────────────────────────────────────────────────────────────────────
 * `ais-shared` deploy (2026-09-16, first real run of
 * nitric.ais-shared.yaml): that stack's Nitric app image includes this same
 * `scheduler` service (nothing in nitric.yaml lets a stack drop a service),
 * but the shared AIS project holds no tenant credentials at all — every
 * nixpacks-* entry here (centralized or not) would just fail on missing
 * Supabase/org config, on a real Cloud Scheduler trigger Nitric provisions
 * regardless of `min-instances: 0`. `AIS_SHARED_SCHEDULER=true` (hardcoded
 * into `deploy-ais-shared.yml`'s own `.env` step, not a GH secret/var — this
 * deploy never needs it to vary) skips registering ANY nixpacks-* cadence in
 * that context — this deploy's only real job is `ais-relay` (its own Cloud
 * Run service, wired directly in nitric.yaml, unaffected by this file).
 * ─────────────────────────────────────────────────────────────────────────
 * `seed-bundle-macro` decomposition (2026-09-23, biovita GCP cost incident
 * follow-up — see biovita_gcp_scheduler_cost_pause_2026_09_21.md): unlike
 * every other bundle above, this one is NOT registered as a single daily
 * cadence. Its 15 sections are hand-registered near the bottom of this file
 * (see DECOMPOSED_BUNDLES / MACRO_BUNDLE_SECTIONS), each on its own real
 * cadence, each invoking `scripts/seed-bundle-macro.mjs --section=<Label>` so
 * a single Cloud Run request only ever covers one section instead of up to
 * 15 stacked sequentially. Railway is untouched — it still runs the full
 * bundle daily via railway-services.json, unchanged.
 * ─────────────────────────────────────────────────────────────────────────
 *
 * Scaffold-only pass — see docs/architecture/nitric-gcp-scaffold.md.
 */

import { schedule } from '@nitric/sdk';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startPipelineConfigHydration } from '../../server/_shared/pipeline-config-hydration';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

// OQ-P7 (backlog doc-4 (was PLATFORM_ARCHITECTURE.md) Workstream 5): every spawned seed script
// below reads its data-source keys via plain `process.env.<KEY>`. Awaited
// before any schedule is registered so the very first scheduled tick already
// sees a hydrated env; spawn()'d children inherit this process's env by
// default (no explicit `env` option passed to spawn() below), so this one
// hydration loop covers every child process too.
await startPipelineConfigHydration();

interface RailwayServiceEntry {
  entry: string;
  deployMode: string;
  service: string;
  // backlog doc-5 (was CROSS_ORG_SHARED_DATA_PROPOSAL.md) session 3 — see this file's header
  // comment. Absent/false on every entry except the pilot.
  centralized?: boolean;
}

const railwayServices = JSON.parse(
  readFileSync(path.join(REPO_ROOT, 'scripts', 'railway-services.json'), 'utf8'),
) as RailwayServiceEntry[];

// See this file's header comment. Only ever 'true' in the `data-shared` GH
// Environment (.github/workflows/deploy-data-shared.yml) — every real org
// deploy leaves this unset.
const IS_DATA_SHARED_DEPLOY = process.env.DATA_SHARED_SCHEDULER === 'true';

// See this file's header comment. Only ever 'true' via the hardcoded line in
// .github/workflows/deploy-ais-shared.yml's `.env` step — that deploy has no
// tenant credentials and no `data-shared` role either, so it runs neither
// half of the DATA_SHARED_SCHEDULER filter below.
const IS_AIS_SHARED_DEPLOY = process.env.AIS_SHARED_SCHEDULER === 'true';

/**
 * The three always-on workers described above. Excluded from scheduling
 * entirely rather than given a (wrong) cadence.
 */
const ALWAYS_ON_NOT_SCHEDULED = new Set(['process-simulation-tasks', 'process-deep-forecast-tasks', 'scenario-worker']);

/**
 * biovita GCP cost incident follow-up (2026-09-23,
 * biovita_gcp_scheduler_cost_pause_2026_09_21.md): three services whose
 * single-invocation work is too large for one Cloud Run request, even after
 * the shared/scheduler-service timeout raises (60s -> 120s -> a 360s
 * scheduler-only override), excluded from the standard
 * railway-services.json-driven loop below (same mechanism as
 * ALWAYS_ON_NOT_SCHEDULED, different reason) and instead hand-registered as
 * several independent per-GROUP schedules further down this file, so a
 * single request only ever needs to cover one group's own worst case:
 *   - seed-bundle-macro: 15 independent per-SECTION schedules
 *     (MACRO_BUNDLE_SECTIONS, `--section=<Label>`) — one real intervalMs
 *     cadence per section instead of one daily wrapper running all 15
 *     sequentially.
 *   - seed-grocery-basket: 4 independent per-country-GROUP schedules
 *     (GROCERY_BASKET_GROUPS, `--group=<0-3>`) — real worst case ~600s for
 *     all 24 countries sequential (script's own lockTtlMs comment).
 *   - seed-trade-flows: 3 independent per-reporter-GROUP schedules
 *     (TRADE_FLOWS_GROUPS, `--group=<0-2>`) — script's own header documents
 *     "~8.5 min against UN Comtrade" for the full 6-reporter run.
 * Railway is untouched for all three — each still runs its single full-scope
 * cron exactly as before via railway-services.json.
 */
const SPLIT_INTO_GROUPS = new Set(['seed-bundle-macro', 'seed-grocery-basket', 'seed-trade-flows']);

type Cadence = { kind: 'cron'; expr: string } | { kind: 'every'; rate: string };

/**
 * service name -> real cadence. Every `nixpacks-*` entry in
 * scripts/railway-services.json NOT in ALWAYS_ON_NOT_SCHEDULED must have an
 * entry here — enforced below at module load, not just by convention.
 */
const CADENCES: Record<string, Cadence> = {
  // ---- Bundle services: exact cron from docs/railway-seed-consolidation-runbook.md ----
  'seed-bundle-ecb-eu': { kind: 'cron', expr: '0 13 * * *' }, // daily 13:00 UTC (see runbook: avoids €STR's empty-window)
  'seed-bundle-portwatch': { kind: 'cron', expr: '0 */1 * * *' }, // hourly
  'seed-bundle-static-ref': { kind: 'cron', expr: '0 3 * * 0' }, // weekly, Sunday 03:00 UTC
  'seed-bundle-resilience': { kind: 'cron', expr: '0 */6 * * *' }, // every 6h
  'seed-bundle-resilience-energy-v2': { kind: 'cron', expr: '0 6 * * *' }, // daily 06:00 UTC
  'seed-bundle-derived-signals': { kind: 'cron', expr: '*/5 * * * *' }, // every 5min (Redis-only, fast)
  'seed-bundle-climate': { kind: 'cron', expr: '0 */3 * * *' }, // every 3h
  'seed-bundle-energy-sources': { kind: 'cron', expr: '30 7 * * *' }, // daily 07:30 UTC
  // seed-bundle-macro is NOT registered here — see SPLIT_INTO_GROUPS below.
  // It still runs as one daily 08:00 UTC bundle on Railway (railway-services.json
  // is untouched), but on GCP it's registered as 15 independent per-section
  // schedules further down this file, one real cadence per section instead of
  // one artificial daily wrapper.
  'seed-bundle-health': { kind: 'cron', expr: '0 */1 * * *' }, // hourly
  'seed-bundle-market-backup': { kind: 'cron', expr: '*/5 * * * *' }, // every 5min (ais-relay backup)
  'seed-bundle-relay-backup': { kind: 'cron', expr: '*/30 * * * *' }, // every 30min (ais-relay backup)
  // seed-bundle-regional.mjs's own header docblock gives this cron directly.
  'seed-bundle-regional': { kind: 'cron', expr: '0 */6 * * *' }, // every 6h

  // ---- Confirmed via each script's own "Nx the cron interval" TTL comment ----
  'seed-forecasts': { kind: 'every', rate: '1 hours' },
  // Both of these were ORPHANED until 2026-08-20 (session 31): present in scripts/ but
  // absent from railway-services.json, so nothing ever ran them. Their Redis keys expired
  // and two dashboard panels rendered as broken. See backlog doc-6 (was TASKS.md) item C.
  'seed-economy': { kind: 'every', rate: '1 hours' }, // STRESS_INDEX_TTL=21600 "6h — 6x the 1h cron interval"
  'seed-prediction-markets': { kind: 'every', rate: '30 minutes' }, // CACHE_TTL=10800 "3h — 6x the 30 min cron interval"
  // Same story, found 2026-08-21 while chasing the Trade Policy panel: both were
  // orphaned, so `trade:*` had ZERO keys. Cadences here are the ones each script's
  // own TTL comments are already written against — don't retune one without the other.
  'seed-supply-chain-trade': { kind: 'cron', expr: '0 */6 * * *' }, // TTLs are "8h — 2h buffer over 6h cron cadence"
  // seed-trade-flows is NOT registered here — see SPLIT_INTO_GROUPS below.
  // It still runs as one daily 04:00 UTC job on Railway (railway-services.json
  // is untouched); on GCP it's 3 independent per-reporter-group schedules.
  'seed-insights': { kind: 'every', rate: '30 minutes' }, // CACHE_TTL=10800 "3h — 6x the 30 min cron interval"
  'seed-hs2-chokepoint-exposure': { kind: 'every', rate: '1 days' }, // TTL_SECONDS=172800 "48h — 2x daily cron interval"
  'seed-comtrade-bilateral-hs4': { kind: 'every', rate: '30 days' }, // own code comment: "new monthly Railway cron"

  // ---- Explicit docblock cadence ----
  'seed-forecast-resolutions': { kind: 'every', rate: '1 days' }, // header: "Cron: daily"
  'seed-military-cii': { kind: 'every', rate: '10 minutes' }, // header: "Run cadence ~10 min"

  // ---- runbook's "Standalone seed crons added after this snapshot" table — ----
  // ---- TTL-inferred, runbook itself says confirm against live Railway config ----
  'seed-aaii-sentiment': { kind: 'every', rate: '7 days' }, // weekly (7d TTL)
  'seed-market-quotes': { kind: 'every', rate: '30 minutes' }, // ~30min (30m TTL)
  'seed-commodity-quotes': { kind: 'every', rate: '30 minutes' }, // ~30min (30m TTL)
  'seed-crypto-sectors': { kind: 'every', rate: '1 hours' }, // hourly (1h TTL)
  // 2026-09-06 (session 63) — P14 Phase 2, loop extraction. The one sub-seed of
  // ais-relay.cjs's seedAllMarketData bundle with no standalone replacement:
  // seedSectorSummary → scripts/seed-sector-summary.mjs (S&P sector ETF change%
  // + Yahoo quoteSummary valuations → market:sectors:v2 + the
  // market:quotes:v1:<sectors> companion). Extracting it unblocks deleting the
  // whole relay Market loop. 15min matches api/seed-health.js's
  // 'market:sectors' intervalMin and api/health.js's SEED_META.sectors
  // maxStaleMin 30 (= 2x); TTL 7200 (relay's MARKET_SEED_TTL) clears that gate.
  'seed-sector-summary': { kind: 'every', rate: '15 minutes' },
  'seed-market-breadth': { kind: 'every', rate: '1 days' }, // daily (30d history window)
  'seed-weather-alerts': { kind: 'every', rate: '15 minutes' }, // ~15min (15m TTL)
  'seed-fx-yoy': { kind: 'every', rate: '1 days' }, // daily (25h TTL)

  // ---- UNCONFIRMED — no cron source found anywhere in the repo. Flagged, ----
  // ---- not guessed. Confirm against the live Railway dashboard before deploy. ----
  // runbook: "Monthly recovery cadence; use the active Railway schedule for
  // the existing service" — no exact day/time given anywhere.
  'seed-bundle-resilience-recovery': { kind: 'every', rate: '30 days' },
  // runbook only says "frequent (relay-fallback)"; the script itself
  // (scripts/seed-service-statuses.mjs) carries no TTL/interval constant.
  'seed-service-statuses': { kind: 'every', rate: '15 minutes' },

  // ──────────────────────────────────────────────────────────────────────
  // 2026-08-21 (session 32) — ORPHANED-SEEDER SWEEP.
  //
  // 30 scripts existed in scripts/ but appeared in NO registry, bundle, npm
  // script, scheduler entry, or GitHub workflow, so nothing had ever run
  // them. /api/health was reporting 43 EMPTY + 13 STALE_SEED checks and the
  // two lists corresponded almost one-to-one (earthquakes ↔ seed-earthquakes,
  // cyberThreats ↔ seed-cyber-threats, and so on). This is the same failure
  // class as session 31's four orphans, found by widening the search from
  // "scripts carrying a `Service name:` header" to ALL scripts/seed-*.mjs —
  // the follow-up backlog doc-6 (was TASKS.md) had already flagged as highest-value.
  //
  // Cadence sources, in the priority order this file's header mandates:
  //   1. the script's own "Nx the cron interval" TTL comment (most entries)
  //   2. the health check's declared maxStaleMin, where no TTL comment exists
  //   3. explicitly flagged UNCONFIRMED below where neither exists
  //
  // THREE orphans were deliberately NOT registered — see ORPHANS_NOT_SCHEDULED.
  // ──────────────────────────────────────────────────────────────────────
  'seed-aviation': { kind: 'every', rate: '30 minutes' }, // TTL=10800 "3h — survives ~5 consecutive missed 30min cron ticks"
  'seed-bigmac': { kind: 'every', rate: '7 days' }, // TTL=864000 "10 days — weekly seed with 3-day cron-drift buffer"
  'seed-bundle-imf-extended': { kind: 'every', rate: '30 days' }, // header: "same monthly cadence as seed-imf-macro"; each sub-seeder intervalMs=30*DAY
  'seed-conflict-intel': { kind: 'every', rate: '30 minutes' }, // own comment: "this seeder's 30min cron cadence"
  'seed-cot': { kind: 'every', rate: '7 days' }, // COT_TTL=604800 (7d); "CFTC releases COT every Friday"
  'seed-cyber-threats': { kind: 'cron', expr: '0 */2 * * *' }, // TTL=10800 "3h — survives 1 missed 2h cron cycle"
  'seed-earnings-calendar': { kind: 'cron', expr: '0 */12 * * *' }, // TTL=129600 "36h — 3× a 12h cron interval"
  'seed-earthquakes': { kind: 'every', rate: '1 hours' }, // TTL=21600 "6h — 6x the 1h cron interval"
  'seed-economic-calendar': { kind: 'cron', expr: '0 */12 * * *' }, // TTL=129600 "36h — 3× a 12h cron interval"
  'seed-electricity-prices': { kind: 'every', rate: '1 days' }, // ELECTRICITY_TTL_SECONDS=3d = 3× daily; health maxStaleMin=2880 (48h)
  'seed-ember-electricity': { kind: 'every', rate: '1 days' }, // TTL_SECONDS=259200 "72h = 3× daily cron interval"
  'seed-energy-intelligence': { kind: 'cron', expr: '0 */6 * * *' }, // TTL_SECONDS=86400 "24h = 4× 6h interval"
  // ais-relay.cjs:11659 documents this one's cron exactly — a better source than
  // the TTL inference: "Energy spine seed — standalone Railway cron (0 6 * * *)".
  'seed-energy-spine': { kind: 'cron', expr: '0 6 * * *' },
  'seed-fear-greed': { kind: 'cron', expr: '0 */6 * * *' }, // TTL=64800 "18h = 3x 6h interval"
  // No TTL comment in the script. Cadence from health's own maxStaleMin=360
  // (6h) for `wildfires`/`wildfiresBootstrap`, with the 3× buffer this file
  // treats as the gold standard.
  'seed-fire-detections': { kind: 'cron', expr: '0 */2 * * *' },
  'seed-forecast-bets': { kind: 'every', rate: '1 days' }, // header: "mirrors the seed-forecast-resolutions service" (registered daily above)
  'seed-fuel-prices': { kind: 'every', rate: '7 days' }, // TTL=864000 "10 days — weekly seed with 3-day cron-drift buffer"
  'seed-fx-rates': { kind: 'every', rate: '1 days' }, // TTL=25*3600 "25 hours — covers daily cron with 1h drift buffer"
  // seed-grocery-basket is NOT registered here — see SPLIT_INTO_GROUPS below.
  // It still runs as one weekly job on Railway (railway-services.json is
  // untouched); on GCP it's 4 independent per-country-group schedules.
  'seed-hormuz': { kind: 'cron', expr: '0 6 * * *' }, // header: "Cron: every 24 hours (0 6 * * *)"
  'seed-military-flights': { kind: 'every', rate: '10 minutes' }, // LIVE_TTL=600 (10min); health maxStaleMin=30
  // UNCONFIRMED — warm-ping seeder with no TTL constant and no health entry
  // naming a staleness bound. 6h is a deliberate conservative placeholder for
  // a USNI-fleet/NGA-warnings scrape, flagged rather than presented as sourced.
  'seed-military-maritime-news': { kind: 'cron', expr: '0 */6 * * *' },
  // CACHE_TTL=7200 is the READ cache, not the write cadence. Health declares
  // maxStaleMin=30 for `radiationWatch`, so the seeder must run inside 30min.
  'seed-radiation-watch': { kind: 'every', rate: '15 minutes' },
  'seed-research': { kind: 'every', rate: '1 hours' }, // own comment: "the ~hourly cron"
  'seed-sanctions-pressure': { kind: 'cron', expr: '0 */12 * * *' }, // TTL=15h "3h buffer over 12h cron cadence"
  'seed-security-advisories': { kind: 'every', rate: '1 hours' }, // TTL=10800 "180min — 2h buffer over 1h cron cadence"
  'seed-thermal-escalation': { kind: 'cron', expr: '0 */3 * * *' }, // own comment: "cron is `0 */3 * * *` — every THREE hours, not two"
  'seed-unrest-events': { kind: 'every', rate: '45 minutes' }, // TTL=16200 "4.5h — 6x the 45 min cron interval"
  // ──────────────────────────────────────────────────────────────────────
  // 2026-08-22 (session 35) — found never registered by session 32's own
  // sweep: globalTendersCanadaBuys/globalTendersContractsFinder showed
  // SEED_ERROR because seed-global-tenders.mjs was absent from BOTH the old
  // Railway registry and this file — nothing had ever invoked it. TTL source:
  // own comment "CACHE_TTL_SECONDS = 10_800; // 3h, safely beyond the hourly
  // Railway cadence" — confirms the intended cadence was hourly.
  // ──────────────────────────────────────────────────────────────────────
  'seed-global-tenders': { kind: 'every', rate: '1 hours' },
  // ──────────────────────────────────────────────────────────────────────
  // 2026-08-31 (session 40) — scripts/fetch-gpsjam.mjs was scheduled
  // NOWHERE (not here, not in nitric.yaml, not in any GitHub workflow),
  // so any Redis reset wiped `intelligence:gpsjam:v2` and nothing
  // repopulated it until someone ran the script by hand — /api/gpsjam
  // 503'd in the meantime. Diagnosed originally at the twenty-ninth-session
  // backlog doc-6 (was TASKS.md) entry, re-hit session 40. Cadence source: the script's own
  // header ("Cadence: daily") backed by REDIS_TTL=172800 ("48h" = 2× a
  // daily run) — same TTL/reasoning as seed-hs2-chokepoint-exposure above.
  // Registered by service name `fetch-gpsjam` (the script is fetch-*, not
  // seed-*; scripts/audit-railway-watch-paths.mjs already whitelists that
  // exact basename as a seed-command shape).
  // ──────────────────────────────────────────────────────────────────────
  'fetch-gpsjam': { kind: 'every', rate: '1 days' },
  // ──────────────────────────────────────────────────────────────────────
  // 2026-09-04 (session 57) — backlog doc-4 (was PLATFORM_ARCHITECTURE.md) Workstream 7.
  // server/worldmonitor/news/v1/list-feed-digest.ts had NO seeder: it lazily
  // read-through-caches a ~190-feed RSS crawl under `news:digest:v1:<variant>:
  // <lang>` (TTL 900s), so a cold/expired key means the first dashboard
  // request eats the crawl and regional-news panels show "unavailable" until a
  // background rebuild lands. Under P2 the operator local backend does no
  // fetching, so this key family must be produced server-side and mirrored.
  // scripts/seed-news-digest.mjs HTTP-pings the RPC per (variant, lang) — the
  // RPC does the build + setCachedJson (which fires the mirror notify).
  // Cadence is a hard constraint, NOT an inference: it must stay BELOW
  // list-feed-digest.ts's 900s (15min) cache TTL or the key expires between
  // runs and the cold-hole bug returns. */10 leaves a 5min margin.
  // ──────────────────────────────────────────────────────────────────────
  'seed-news-digest': { kind: 'cron', expr: '*/10 * * * *' },
  // ──────────────────────────────────────────────────────────────────────
  // 2026-09-05 (session 61) — backlog doc-4 (was PLATFORM_ARCHITECTURE.md) P14 Phase 2.
  // Previously invoked only via scripts/ais-relay.cjs's own execFile
  // wrapper — see the (now-removed) ORPHANS_NOT_SCHEDULED entry below this
  // map, which documented the exact gap this closes. Cadence matches the
  // interval ais-relay's own wrapper used (CHOKEPOINT_FLOWS_SEED_INTERVAL_MS
  // = 6h, "matching portwatch seed cadence").
  // ──────────────────────────────────────────────────────────────────────
  'seed-chokepoint-flows': { kind: 'cron', expr: '0 */6 * * *' },
  // ──────────────────────────────────────────────────────────────────────
  // 2026-09-05 (session 62) — backlog doc-4 (was PLATFORM_ARCHITECTURE.md) P14 Phase 2, loop
  // extraction. First of 17 startBootSeedLoop loops confirmed to have NO
  // existing standalone sibling anywhere (checked against this file too —
  // "GSCPI" appeared nowhere in CADENCES before this entry). Cadence
  // matches the deleted loop's own GSCPI_SEED_INTERVAL_MS exactly (24h;
  // "Published monthly; seeded daily to catch fresh releases").
  // ──────────────────────────────────────────────────────────────────────
  'seed-gscpi': { kind: 'every', rate: '1 days' },
  // 2026-09-05 (session 62) — P14 Phase 2. Consolidates four near-identical
  // ais-relay.cjs warm-ping loops (CII 8m / Chokepoints 30m / CableHealth
  // 30m / TemporalAnomalies 15m) into one script on the tightest cadence.
  // See scripts/seed-rpc-warmpings.mjs's header for why over-pinging the
  // 30-min ones is harmless.
  'seed-rpc-warmpings': { kind: 'every', rate: '8 minutes' },
  // ──────────────────────────────────────────────────────────────────────
  // 2026-09-05 (session 63) — P14 Phase 2, loop extraction. Straight port
  // of ais-relay.cjs's startSatelliteSeedLoop (no standalone sibling
  // existed — "satellites" appeared nowhere in CADENCES before this).
  // Cadence matches the deleted loop's SAT_SEED_INTERVAL_MS exactly (2h)
  // and api/health.js's SEED_META.satellites.maxStaleMin (240min = 2x).
  // ──────────────────────────────────────────────────────────────────────
  'seed-satellites': { kind: 'every', rate: '2 hours' },
  // 2026-09-05 (session 63) — P14 Phase 2, loop extraction. Port of
  // ais-relay.cjs's startPositiveEventsSeedLoop (no standalone sibling; the
  // GDELT throttle moved to _gdelt-fetch.mjs's shared cross-process rate
  // gate). Cadence matches the deleted loop's POSITIVE_EVENTS_INTERVAL_MS
  // (15min). TTL raised to 75min to clear the 60-min health staleness gate.
  'seed-positive-events': { kind: 'every', rate: '15 minutes' },
  // 2026-09-05 (session 63) — P14 Phase 2, loop extraction. Ports of
  // ais-relay.cjs's startWsbTickersSeedLoop / startSocialVelocitySeedLoop.
  // Reddit fetching (ScrapeCreators→OAuth→public) moved to the shared
  // scripts/_reddit-hot.cjs. Cadence matches each deleted loop's
  // {WSB_TICKERS,SOCIAL_VELOCITY}_INTERVAL_MS (3h) and api/health.js's
  // maxStaleMin 540 (= 3x). Both data-key TTLs (43200s / 12h) already clear
  // that gate.
  'seed-wsb-tickers': { kind: 'every', rate: '3 hours' },
  'seed-social-velocity': { kind: 'every', rate: '3 hours' },
  // 2026-09-05 (session 63) — P14 Phase 2, loop extraction. Straight port of
  // ais-relay.cjs's startUsniFleetSeedLoop (no standalone sibling existed).
  // Cadence matches the deleted loop's USNI_SEED_INTERVAL_MS (6h) and
  // api/health.js's SEED_META.usniFleet.maxStaleMin (720min = 2x).
  'seed-usni-fleet': { kind: 'every', rate: '6 hours' },
  // 2026-09-05 (session 63) — P14 Phase 2, loop extraction. Straight port of
  // ais-relay.cjs's startPizzintSeedLoop (no standalone sibling existed;
  // scripts/fetch-pizzint-bases.mjs is a different, base-list job). Cadence
  // matches the deleted loop's PIZZINT_SEED_INTERVAL_MS (10min) and
  // api/health.js's SEED_META.pizzint.maxStaleMin (30min = 3x).
  'seed-pizzint': { kind: 'every', rate: '10 minutes' },
  // 2026-09-05 (session 63) — P14 Phase 2, loop extraction as a NOTIFICATION
  // migration (full UCDP/Weather treatment): ais-relay.cjs's
  // startCorridorRiskSeedLoop / startShippingStressSeedLoop moved to
  // scripts/seed-corridor-risk.mjs / scripts/seed-shipping-stress.mjs, each on
  // the runSeed contract with an afterPublish hook carrying the corridor_risk /
  // shipping_stress publisher. No standalone sibling existed. Cadences match the
  // deleted loops' CORRIDOR_RISK_SEED_INTERVAL_MS (60min) /
  // SHIPPING_STRESS_INTERVAL_MS (15min) and api/health.js's
  // SEED_META.{corridorrisk.maxStaleMin 120 = 2x, shippingStress.maxStaleMin 45
  // = 3x}. Both data-key TTLs (14400s / 3600s) already clear those gates.
  'seed-corridor-risk': { kind: 'every', rate: '1 hours' },
  'seed-shipping-stress': { kind: 'every', rate: '15 minutes' },
  // 2026-09-06 (session 64) — P14 Phase 2, loop extraction as a NOTIFICATION
  // migration: ais-relay.cjs's startClassifySeedLoop moved to
  // scripts/seed-classify.mjs (hand-rolled, not runSeed — it writes N
  // classify:sebuf: cache keys, a conditional news:threat:summary:v1 canonical,
  // and emits rss_alert notifications mid-run). The rss_alert publisher, the
  // relay* importance-score block, the threat-country attribution tables, and
  // the CLASSIFY_LLM_PROVIDERS fallback chain moved with it. Cadence matches the
  // deleted loop's CLASSIFY_SEED_INTERVAL_MS (15min); one run takes ~12min
  // (4×3min inter-variant stagger) and a Redis lock (TTL 20min) makes an
  // overrunning tick a no-op. api/health.js's SEED_META.newsThreatSummary
  // maxStaleMin is 60; the canonical TTL was raised 1200s→7200s so it clears
  // that gate strictly (tests/seed-ttl-outlives-staleness-fleet.test.mjs).
  'seed-classify': { kind: 'every', rate: '15 minutes' },
  // 2026-09-07 (session 67) — P14 Phase 2 tail (Workstream 7): the Telegram
  // MTProto poll loop moved out of scripts/ais-relay.cjs to
  // scripts/seed-telegram.mjs as a per-org Cloud Scheduler `--once` job
  // (decision P18 — Telegram creds are not public data and cannot ride the
  // one shared AIS-ingest deploy). Hand-rolled, not runSeed: it merges a
  // rolling window of the last N message objects into
  // intelligence:telegram-feed:v1 and persists per-channel read cursors to
  // Redis (intelligence:telegram-feed:cursor:v1) so a one-shot job dedupes
  // across ticks the way the long-lived relay process did in memory. A
  // concurrency-1 Redis lock (intelligence:telegram-poll, TTL 5min) makes an
  // overrunning tick a no-op — a second live MTProto session invalidates the
  // first with AUTH_KEY_DUPLICATED. Cadence is 5min, NOT the relay loop's 60s
  // TELEGRAM_POLL_INTERVAL_MS: each `--once` run reconnects a fresh MTProto
  // session (seconds of overhead + FLOOD_WAIT risk on a 60s cadence), and
  // 5min still clears api/health.js's SEED_META.telegramFeed.maxStaleMin (10).
  'seed-telegram': { kind: 'every', rate: '5 minutes' },
  // 2026-09-07 (session 67) — P14 Phase 2 tail: the TransitSummary merge moved
  // out of scripts/ais-relay.cjs to this per-org cron. It SUPERSEDES decision
  // P16 for the summary half — P16 assumed a per-org relay, but the relay is
  // now ONE shared deploy and this merge's other inputs (supply_chain:portwatch:v1
  // + supply_chain:corridorrisk:v1) are per-org. It reads the bridged pure-AIS
  // supply_chain:chokepoint_transits:v1 (from scripts/sync-ais-results.mjs) +
  // the org's own portwatch + corridor-risk. Cadence matches the deleted loop's
  // TRANSIT_SUMMARY_INTERVAL_MS (10min); TTL 3600 already clears
  // api/health.js's SEED_META.transitSummaries.maxStaleMin (30).
  'seed-transit-summaries': { kind: 'every', rate: '10 minutes' },
  // 2026-09-07 (session 67) — P14 Phase 2 tail / decision P17: bridges the
  // shared AIS-ingest service's pure-AIS output
  // (supply_chain:chokepoint_transits:v1 + its seed-meta) from the shared "AIS
  // results" Upstash into THIS org's Upstash, so seed-transit-summaries above
  // (and get-chokepoint-status via the operator mirror) read it locally. Every
  // ~2min — within the ~30-60s streaming staleness P8 already accepts. Copies
  // bytes, computes nothing; not a seeder.
  'sync-ais-results': { kind: 'every', rate: '2 minutes' },
  // 2026-09-15 (session 3, backlog doc-5 (was CROSS_ORG_SHARED_DATA_PROPOSAL.md)) — the
  // generalized changelog+cursor bridge (see this file's header comment and
  // scripts/sync-shared-results.mjs's own header). Unlike sync-ais-results'
  // blind 2-key poll, cost here scales with what changed, not with source
  // count, so a tighter cadence than AIS's is affordable without repeating
  // the scaling problem session 2 flagged. 5min still comfortably clears
  // the changelog's ~10k-entry MAXLEN trim window for any plausible write
  // rate at pilot scale (one seeder, monthly cadence).
  'sync-shared-results': { kind: 'every', rate: '5 minutes' },
};

/**
 * Orphaned scripts found by the session-32 sweep that are deliberately NOT
 * scheduled. Recorded here so the next sweep does not "rediscover" them and
 * register them by mistake — the reason is in each script's own header.
 *
 *   seed-recall-benchmark  — runs in .github/workflows/feed-validation.yml;
 *                            its header says so: "no Railway slot".
 *   seed-consumer-prices   — header: "IMPORTANT: This is a MANUAL FALLBACK
 *                            script only. Do NOT configure as a Railway cron."
 *                            consumer-prices-core's publish.ts is the writer.
 *   seed-iran-events       — header: "Iran-events domain sunset (war ended
 *                            2026-07). Default OFF" + manually re-seeded.
 *
 *   seed-chokepoint-flows used to be listed here too (ais-relay.cjs spawned
 *   it via execFile, never independently scheduled) — resolved session 61,
 *   see its own CADENCES entry above and backlog doc-4 (was PLATFORM_ARCHITECTURE.md) P14 Phase 2.
 */
const ORPHANS_NOT_SCHEDULED = ['seed-recall-benchmark', 'seed-consumer-prices', 'seed-iran-events'] as const;
void ORPHANS_NOT_SCHEDULED;

function runScriptOnce(entryRelativePath: string, extraArgs: string[] = []): () => Promise<void> {
  return () =>
    new Promise<void>((resolve, reject) => {
      const child = spawn('node', [entryRelativePath, ...extraArgs], { cwd: REPO_ROOT, stdio: 'inherit' });
      child.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`${entryRelativePath} exited with code ${code}`));
      });
      child.on('error', reject);
    });
}

const nixpacksEntries = railwayServices.filter((svc) => {
  if (!svc.deployMode.startsWith('nixpacks')) return false;
  // See this file's header comment: ais-shared runs NEITHER half of the
  // data-shared filter below — it has no tenant creds and isn't the
  // data-shared deploy either, so no nixpacks-* cadence belongs here at all.
  if (IS_AIS_SHARED_DEPLOY) return false;
  const isCentralized = svc.centralized === true;
  // See this file's header comment: the data-shared deploy runs ONLY
  // centralized entries; every org's own deploy runs everything ELSE.
  return IS_DATA_SHARED_DEPLOY ? isCentralized : !isCentralized;
});

for (const svc of nixpacksEntries) {
  if (ALWAYS_ON_NOT_SCHEDULED.has(svc.service) || SPLIT_INTO_GROUPS.has(svc.service)) continue;

  const cadence = CADENCES[svc.service];
  if (!cadence) {
    // A new nixpacks-* entry landed in railway-services.json since this file
    // was last updated. Fail loudly at deploy/build time rather than falling
    // back to a silent guessed rate for a script nobody's looked at yet.
    throw new Error(
      `gcp/scheduler/main.ts: no cadence registered for railway service "${svc.service}" ` +
        `(${svc.entry}). Add it to CADENCES or ALWAYS_ON_NOT_SCHEDULED before deploying.`,
    );
  }

  const run = runScriptOnce(svc.entry);
  const handler = async () => {
    await run();
  };

  if (cadence.kind === 'cron') {
    schedule(svc.service).cron(cadence.expr, handler);
  } else {
    schedule(svc.service).every(cadence.rate, handler);
  }
}

// ──────────────────────────────────────────────────────────────────────────
// 2026-09-05 — P14 Phase 1 (backlog doc-4 (was PLATFORM_ARCHITECTURE.md) Workstream 5): "no
// pinned instances per org." These four registrations are hand-written, NOT
// driven by scripts/railway-services.json like the loop above — deliberately.
// Railway is still the live production deploy for the pre-pivot
// single-tenant fork (nitric-deploy.yml's own header: `nitric up` has never
// been run against apps-453107 for real), and that file is Railway's actual
// config source. Changing it to redirect these four scripts through the
// nixpacks-driven loop above would alter what Railway itself does with them.
// These entries exist ONLY for the GCP/Nitric deploy target this file
// already serves, alongside it, without touching Railway's config at all.
//
//   - `queue-worker` — scripts/queue-worker.mjs (new), one scheduled tick of
//     the 3 forecast/scenario queue consumers that ALWAYS_ON_NOT_SCHEDULED
//     above still excludes from the loop (they were always-on Railway
//     workers, not periodic crons — see that Set's own comment). All three
//     are already async pending→poll flows, so a ~1min queue latency is
//     fine. See scripts/queue-worker.mjs's header for why it bypasses the
//     process-simulation-tasks.mjs / process-deep-forecast-tasks.mjs wrapper
//     scripts entirely.
//   - `digest-notifications` — scripts/seed-digest-notifications.mjs is
//     already one-shot (Dockerfile.digest-notifications's CMD runs it
//     directly); only the trigger mechanism changes here, from Railway's own
//     Cron Schedule feature (30 min, external config) to this schedule.
//   - `publish-bootstrap-tiers-fast` / `-slow` — scripts/publish-bootstrap-
//     tiers.mjs already supports one-shot `--tier=fast`/`--tier=slow`
//     invocations as an alternative to its `--loop` mode (which is what
//     Dockerfile.publish-bootstrap-tiers still runs for Railway); this
//     reuses that existing flag rather than a script change.
// ──────────────────────────────────────────────────────────────────────────
schedule('queue-worker').every('1 minutes', async () => {
  await runScriptOnce('scripts/queue-worker.mjs')();
});

schedule('digest-notifications').cron('*/30 * * * *', async () => {
  await runScriptOnce('scripts/seed-digest-notifications.mjs')();
});

schedule('publish-bootstrap-tiers-fast').cron('*/2 * * * *', async () => {
  await runScriptOnce('scripts/publish-bootstrap-tiers.mjs', ['--tier=fast'])();
});

schedule('publish-bootstrap-tiers-slow').cron('*/10 * * * *', async () => {
  await runScriptOnce('scripts/publish-bootstrap-tiers.mjs', ['--tier=slow'])();
});

// ──────────────────────────────────────────────────────────────────────────
// 2026-09-23 — biovita GCP cost incident follow-up (see DECOMPOSED_BUNDLES
// above and memory biovita_gcp_scheduler_cost_pause_2026_09_21.md). Hand-written
// like the four entries above — GCP-only, does not touch railway-services.json
// or Railway's own daily seed-bundle-macro.mjs cron. One Cloud Scheduler entry
// per section, cadence matching that section's own intervalMs in
// scripts/seed-bundle-macro.mjs exactly (kept in sync by hand — there is no
// single source both files read from). scripts/generate-nitric-org-stack.mjs's
// `scheduler` service override (360s Cloud Run timeout) is what actually makes
// the two heaviest sections (BIS-LBS ~240s, FATF-Listing ~250s real worst case)
// fit; this decomposition is what stops them from ever having to share a
// request with 14 siblings on an unlucky day.
// ──────────────────────────────────────────────────────────────────────────
const MACRO_BUNDLE_SECTIONS: Array<{ section: string; cadence: Cadence }> = [
  { section: 'BIS-Data', cadence: { kind: 'every', rate: '12 hours' } },
  { section: 'China-Macro', cadence: { kind: 'every', rate: '36 hours' } },
  { section: 'China-Release-Calendar', cadence: { kind: 'every', rate: '36 hours' } },
  { section: 'BIS-Extended', cadence: { kind: 'every', rate: '12 hours' } },
  { section: 'BLS-Series', cadence: { kind: 'every', rate: '1 days' } },
  { section: 'Eurostat', cadence: { kind: 'every', rate: '1 days' } },
  { section: 'Eurostat-HousePrices', cadence: { kind: 'every', rate: '7 days' } },
  { section: 'Eurostat-GovDebtQ', cadence: { kind: 'every', rate: '2 days' } },
  { section: 'Eurostat-IndProd', cadence: { kind: 'every', rate: '1 days' } },
  { section: 'IMF-Macro', cadence: { kind: 'every', rate: '30 days' } },
  { section: 'National-Debt', cadence: { kind: 'every', rate: '30 days' } },
  { section: 'FAO-FFPI', cadence: { kind: 'every', rate: '1 days' } },
  { section: 'WB-External-Debt', cadence: { kind: 'every', rate: '30 days' } },
  { section: 'BIS-LBS', cadence: { kind: 'every', rate: '7 days' } },
  { section: 'FATF-Listing', cadence: { kind: 'every', rate: '30 days' } },
];

for (const { section, cadence } of MACRO_BUNDLE_SECTIONS) {
  const scheduleName = `seed-bundle-macro-${section.toLowerCase()}`;
  const handler = async () => {
    await runScriptOnce('scripts/seed-bundle-macro.mjs', [`--section=${section}`])();
  };
  if (cadence.kind === 'cron') {
    schedule(scheduleName).cron(cadence.expr, handler);
  } else {
    schedule(scheduleName).every(cadence.rate, handler);
  }
}

// ──────────────────────────────────────────────────────────────────────────
// 2026-09-23 — biovita GCP cost incident follow-up (see SPLIT_INTO_GROUPS
// above). Same weekly cadence as the single job this replaces
// (scripts/seed-grocery-basket.mjs's own GROUP_COUNT — kept in sync by hand,
// there is no single source both files read from). Each group covers a
// contiguous slice of shared/grocery-basket.json's countries; the script
// itself merges in every OTHER country's last-known entry from the previous
// snapshot before recomputing the cross-country outlier gate and ranking, so
// the canonical key's `countries` array always reflects the full list even
// though only one group is freshly fetched per invocation.
// ──────────────────────────────────────────────────────────────────────────
for (let group = 0; group < 4; group++) {
  schedule(`seed-grocery-basket-group-${group}`).every('7 days', async () => {
    await runScriptOnce('scripts/seed-grocery-basket.mjs', [`--group=${group}`])();
  });
}

// ──────────────────────────────────────────────────────────────────────────
// 2026-09-23 — biovita GCP cost incident follow-up (see SPLIT_INTO_GROUPS
// above). Same daily cadence as the single job this replaces
// (scripts/seed-trade-flows.mjs's own REPORTER_GROUPS — kept in sync by
// hand, same caveat as above). Staggered 15min apart, not all at 04:00,
// because — unlike grocery-basket's per-country web scrapes, which hit
// different site domains per country — all 3 groups share ONE upstream
// (UN Comtrade), and the script's own INTER_REQUEST_DELAY_MS=3000 pacing
// was tuned assuming a single sequential process, not 3 independent Cloud
// Run invocations hitting Comtrade at the exact same instant.
// ──────────────────────────────────────────────────────────────────────────
const TRADE_FLOWS_GROUPS: Array<{ group: number; expr: string }> = [
  { group: 0, expr: '0 4 * * *' },
  { group: 1, expr: '15 4 * * *' },
  { group: 2, expr: '30 4 * * *' },
];
for (const { group, expr } of TRADE_FLOWS_GROUPS) {
  schedule(`seed-trade-flows-group-${group}`).cron(expr, async () => {
    await runScriptOnce('scripts/seed-trade-flows.mjs', [`--group=${group}`])();
  });
}
