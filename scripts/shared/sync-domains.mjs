/**
 * Canonical "does this key belong in the operator local-mirror" classifier.
 *
 * Single source of truth for TWO independent concerns that must never drift
 * apart:
 *   - the READ side: vscode-extension/sidecar/local-sync.mjs's periodic full
 *     rescan, which SCANs the whole keyspace and keeps every key
 *     classifyKey() does not mark 'deny' (then applies keepKey() for the one
 *     user-scoped prefix — see 'mirror-filtered' below).
 *   - the WRITE side: scripts/_seed-utils.mjs's notifyChange() and
 *     server/_shared/sync-notify.ts's notifyKeyChanged() (the fast-path push
 *     nudge fired after a real write lands), both gated on isMirroredKey() so
 *     a key the rescan would never mirror doesn't get pushed either.
 *
 * server/_shared/sync-notify.ts (the RPC-handler write-side twin, used by
 * setCachedJson/runRedisPipeline) is a Vercel Edge-bundled TypeScript file,
 * but it IMPORTS isMirroredKey() from this module directly (esbuild inlines
 * it at build time — same cross-directory pattern server/_shared/llm.ts and
 * simulation-queue.ts already use). An earlier version hand-duplicated the
 * list on the incorrect claim that no such path existed, and it drifted
 * once; the import removed that risk class (2026-08-23).
 *
 * ---------------------------------------------------------------------------
 * DENYLIST, not allowlist (platform pivot, Workstream 4 / backlog doc-4 (was PLATFORM_ARCHITECTURE.md) P6).
 *
 * This module used to export a ~55-entry SYNC_PREFIXES allowlist. Every new
 * seeded domain had to be added to it by hand, and the failure mode when
 * someone forgot was silent — a panel with live data in the browser and a
 * permanently empty box in the VS Code mirror (the "theater-posture: was
 * never mirrored" class of bug, hit ~20 times). The model is now inverted:
 * a key is mirrored UNLESS it matches a deny rule below, so a fresh data
 * prefix mirrors with zero code change.
 *
 * THREE states, not two:
 *   'deny'            — never mirrored, never pushed. Credentials, live
 *                       worker queues, infra/bookkeeping, probes.
 *   'mirror'          — mirrored wholesale by the rescan; pushed on the
 *                       fast path. The default for anything not denied.
 *   'mirror-filtered' — mirrored by the rescan but only after keepKey()
 *                       scopes it to THIS operator; NEVER pushed on the fast
 *                       path, because sync:notify is one global channel with
 *                       no per-recipient filtering (the session-39 leak fix).
 *                       Only `brief:` (minus the shared `brief:llm:` subtree)
 *                       is in this state.
 * ---------------------------------------------------------------------------
 */

/**
 * Prefixes denied outright. Split into groups purely for the rationale; the
 * check is a flat startsWith() over all of them.
 *
 * Each entry was classified by READING its keys against the real store, not
 * by its name — the block that used to sit at the foot of SYNC_PREFIXES
 * headed "DELIBERATELY EXCLUDED, verified by reading the keys."
 */
const DENY_PREFIXES = [
  // News-dedup + tracking. `story:` alone is ~69% of all keys in the shared
  // store and carries no article content — the single largest bloat item.
  'story:',

  // Notification / eventing / lock bookkeeping.
  'wm:', // notification dedup, an events queue, locks
  'digest:', // notification accumulator + last-run marker
  'baseline:', // internal statistical accumulator state

  // Upstream-fetch scratch (abuseipdb lookups, cyber first-seen markers, ...).
  'cache:',

  // Sync-job bookkeeping written by the seed pipeline itself.
  // NOTE: `seed-meta:*` is deliberately NOT denied (was until 2026-09-26).
  // It's tiny, and it is the ONLY freshness signal api/health.js
  // readSeedMeta() has — with 0 seed-meta rows in the mirror every key with
  // data graded STALE_SEED and local /api/health was permanently UNHEALTHY
  // on every install (wmtest v2.13.16 data-pipeline review, finding B). The
  // MCP freshness-audit prompt + seed-meta resource read it too.
  'seed-routes:',
  'seed-activated:',
  'seed-lock:',

  // The real-time-sync plumbing itself. `sync:changelog` is a live stream
  // key SCAN returns; `sync:notify` is the pub/sub channel; a cursor may be
  // parked here too. Default-allow would mirror the changelog into every
  // operator's cache — this prefix is the clearest example of why the
  // denylist inversion needs an explicit audit rather than just the P6
  // shape patterns.
  'sync:',

  // Infrastructure, health, probes, rate limiting.
  // `health:` is scoped to api/health.js's own incident bookkeeping ONLY —
  // same bug class as the `cf:` → `cf:cache:` narrowing below. A blanket
  // `health:` deny (until 2026-09-26) also swallowed the health-variant
  // DISPLAY datasets (health:disease-outbreaks:v1, health:air-quality:v1,
  // health:vpd-tracker:{realtime,historical}:v1, health:china-coverage:v1),
  // leaving those panels permanently blank on every local install. Found by
  // wmtest's v2.13.16 data-pipeline review. See sync-domains.test.mjs.
  'health:last-failure',
  'health:failure-log', // also covers health:failure-log-sig
  'health:verdict:',
  'rate:', // P6 shape pattern — kept even though the live keys use `rl:`
  'rl:', // the ACTUAL @upstash/ratelimit prefix (rl:, rl:ep, rl:scope, rl:apikey:*)
  'llm:', // LLM spend / daily-usage meters (NOTE: the LLM *output* caches
  //          summary:* and classify:* are NOT here — they are the whole
  //          point of a shared mirror and stay 'mirror')
  'relay:',
  // `cf:cache:` — Cloudflare cache-purge bookkeeping, NOT display data.
  // Scoped narrowly on purpose: the ONLY other `cf:` keys in the store are
  // `cf:radar:ddos:v1` / `cf:radar:traffic-anomalies:v1` (Cloudflare Radar —
  // the sole data source for the DDoS + traffic-anomaly infra panels, pure
  // Redis readers with no fetch fallback). A blanket `cf:` deny (the shape it
  // had until 2026-09-06 / session 65) left both panels permanently blank on
  // the operator mirror — a name-based misclassification the Workstream 4
  // "read the real keys" audit missed. See sync-domains.test.mjs.
  'cf:cache:',
  'shared:',
  'ci-sebuf:',
  'wm-smoke-test:',
  // NOTE: no `temporal:` deny — its only key in the store is
  // temporal:anomalies:v1, the Temporal Anomalies panel's data (was denied
  // until 2026-09-26, same wmtest review as the `health:` note above).

  // Preview/dev-deploy-prefixed keys. Largely moot now that each org has its
  // own Upstash DB, but harmless to keep and correct if a shared DB is ever
  // used again (redis.ts ~line 475 relies on exactly this rejection).
  'preview:',

  // Credential. Its only key is `acled:oauth:token`, also caught by the
  // `:oauth:` shape rule below — listed explicitly so the intent is legible.
  'acled:',

  // Session-pattern shapes as prefixes (the suffix/substring shapes are
  // handled separately below).
  'session:',
  'idempotency:',
  'ratelimit:',
  'lock:',
];

/**
 * Shape patterns — a key is denied if it ENDS WITH any of these, regardless
 * of domain. Catches credentials and pagination/sync bookkeeping that live
 * under an otherwise-mirrored prefix.
 */
const DENY_SUFFIXES = [':token', ':secret', ':cursor'];

/**
 * Shape patterns — a key is denied if it CONTAINS any of these anywhere.
 * `:oauth:` catches `<provider>:oauth:token` / `:oauth:refresh`; `smoke-test:`
 * catches both `wm-smoke-test:` and `wm:smoke-test:` variants.
 */
const DENY_SUBSTRINGS = [':oauth:', 'smoke-test:'];

/**
 * Narrow exclusions WITHIN an otherwise-mirrored prefix — keys that are
 * internal implementation bookkeeping, not display data, but fall under a
 * broad prefix that is legitimately mirrored for other reasons.
 *
 * `forecast:simulation-task*` (server/_shared/_simulation-queue-constants.mjs
 * / scripts/_simulation-queue-constants.mjs's SIMULATION_TASK_KEY_PREFIX +
 * SIMULATION_TASK_QUEUE_KEY) is a live worker task queue — the ZSET the
 * simulation worker ZRANGEs to discover pending runs — not a result an
 * operator dashboard shows. `forecast:` reads as data, so no shape pattern
 * catches it; it was added here 2026-08-23 after prefix reasoning failed on
 * it once already (tests/simulation-queue-parity.test.mts broke). Carry it
 * across the allowlist→denylist inversion verbatim — the inversion does not
 * change the fact that `forecast:` display data IS wanted and this one
 * sub-family is NOT.
 */
const MIRROR_EXCLUDED_PREFIXES = ['forecast:simulation-task'];

/**
 * `brief:` is the one user-scoped prefix. Its keys come in three shapes and
 * exactly one subtree is shared:
 *   brief:llm:description:<hash>  — shared LLM output, safe for everyone
 *   brief:latest:<userId>         — pointer, user-scoped
 *   brief:<userId>:<slot>         — brief content, user-scoped
 * The shared subtree is 'mirror'; everything else under `brief:` is
 * 'mirror-filtered' — the rescan keeps it but only after local-sync.mjs's
 * keepKey() narrows it to the current operator's own userId, and the
 * fast-path push skips it entirely (sync:notify has no per-recipient
 * filtering — a `brief:<otherUser>:*` row pushed there lands in EVERY
 * operator's mirror, which is the session-39 leak this split prevents).
 */
function isSharedBriefKey(key) {
  return key.startsWith('brief:llm:');
}
function isBriefKey(key) {
  return key.startsWith('brief:');
}

/**
 * @param {unknown} key
 * @returns {'deny' | 'mirror' | 'mirror-filtered'}
 */
export function classifyKey(key) {
  if (typeof key !== 'string' || key.length === 0) return 'deny';

  if (DENY_PREFIXES.some((p) => key.startsWith(p))) return 'deny';
  if (DENY_SUFFIXES.some((s) => key.endsWith(s))) return 'deny';
  if (DENY_SUBSTRINGS.some((s) => key.includes(s))) return 'deny';
  if (MIRROR_EXCLUDED_PREFIXES.some((p) => key.startsWith(p))) return 'deny';

  if (isBriefKey(key)) return isSharedBriefKey(key) ? 'mirror' : 'mirror-filtered';

  return 'mirror';
}

/**
 * ---------------------------------------------------------------------------
 * AIS-results bridge namespace (P14 Phase 2 tail / decision P17).
 *
 * SEPARATE CONCERN from classifyKey() above. classifyKey answers "does this
 * key belong in the operator's local SQLite mirror". This answers "is this
 * key produced by the ONE shared AIS-ingest deploy (ais-relay.cjs) and
 * therefore copied by scripts/sync-ais-results.mjs from the shared 'AIS
 * results' Upstash into each org's own Upstash".
 *
 * The shared AIS service holds only its own credentials (P17) — it does not
 * write into any tenant's DB. Its pure-AIS output is bridged per-org instead.
 * Currently just the chokepoint-transit counts (seedChokepointTransits);
 * everything else the relay emits (Oref history, the /ais/snapshot HTTP body)
 * is either denied from the mirror or served over WS_RELAY_URL directly.
 *
 * A key matches if it EQUALS an entry or starts with an entry that ends in
 * ':' (prefix form) — mirrors the flat startsWith() style used above.
 * ---------------------------------------------------------------------------
 */
export const AIS_RESULTS_KEYS = [
  'supply_chain:chokepoint_transits:v1',
  'seed-meta:supply_chain:chokepoint_transits',
];

/** @param {unknown} key @returns {boolean} */
export function isAisResultsKey(key) {
  if (typeof key !== 'string' || key.length === 0) return false;
  return AIS_RESULTS_KEYS.some((k) => key === k || (k.endsWith(':') && key.startsWith(k)));
}

/**
 * ---------------------------------------------------------------------------
 * Shared-data bridge namespace (backlog doc-5 (was CROSS_ORG_SHARED_DATA_PROPOSAL.md), session 3
 * design + pilot).
 *
 * SEPARATE CONCERN from both classifyKey() above and the AIS-results block
 * above it. This answers "is this key produced by the ONE shared `data-shared`
 * deploy (a subset of scripts/railway-services.json entries flagged
 * `centralized: true`, run by gcp/scheduler/main.ts in its shared-deploy
 * context) and therefore copied by scripts/sync-shared-results.mjs from the
 * shared 'data-shared' Upstash into each org's own Upstash".
 *
 * Same trust shape as AIS_RESULTS_KEYS: the `data-shared` deploy holds only
 * its own credentials, never a tenant's — it writes into the shared store,
 * and each org's own bridge cron pulls from there into that org's Upstash.
 * Unlike AIS (one persistent-connection source, 2 keys, ever), this list
 * grows over time as more `scripts/seed-*.mjs` entries get their
 * `railway-services.json` entry flagged `centralized: true` — add each
 * migrated seeder's key prefix here in the same commit that flips the flag,
 * so sync-shared-results.mjs's defense-in-depth check
 * (isSharedDataKey()) and the flag stay in sync by construction rather than
 * by convention.
 *
 * Pilot (session 3): `comtrade-bilateral-hs4` only. See
 * scripts/seed-comtrade-bilateral-hs4.mjs's own KEY_PREFIX/META_KEY consts —
 * duplicated here (not imported) because that script also runs standalone,
 * per-org, before/if it's ever migrated back, and this list must reflect
 * only what's ACTUALLY centralized right now, not everything the script is
 * capable of writing.
 *
 * A key matches if it EQUALS an entry or starts with an entry that ends in
 * ':' (prefix form) — same convention AIS_RESULTS_KEYS uses above.
 *
 * KNOWN LIMITATION, confirmed live against real Redis (session 3 local
 * rehearsal, not just this file's own tests): an isSharedDataKey() entry
 * whose prefix ALSO matches one of classifyKey()'s DENY_PREFIXES above (e.g.
 * `seed-meta:comtrade:bilateral-hs4`, under `seed-meta:`) can NEVER reach
 * scripts/sync-shared-results.mjs's changelog fast path — notifyChange()
 * (the only writer of the shared store's `sync:changelog`) gates on
 * isMirroredKey(), which is classifyKey() itself, so a denied key's write
 * never produces a changelog entry at all, full stop, regardless of whether
 * the writer calls notifyMirroredWrites() or not. This is BY DESIGN for
 * classifyKey()'s own purpose (operator-mirror relevance) — `seed-meta:*` is
 * denied because it's pipeline bookkeeping, not display data — but it means
 * such a key is bridged ONLY via sync-shared-results.mjs's 6h-gated
 * full-reconcile backstop, permanently, not as a transient gap awaiting a
 * one-line notify fix elsewhere. Confirmed empirically: comtrade's own
 * `writeMeta()` doesn't call notifyMirroredWrites() at all (unlike its main
 * per-country batches, which do) — adding the call would change nothing,
 * since notifyChange() would silently no-op on the deny check regardless.
 * A future SHARED_DATA_KEY_PREFIXES entry under any deny-listed prefix
 * inherits this same ceiling — worth knowing before assuming it needs
 * near-real-time freshness.
 * ---------------------------------------------------------------------------
 */
export const SHARED_DATA_KEY_PREFIXES = [
  'comtrade:bilateral-hs4:',
  'seed-meta:comtrade:bilateral-hs4',
];

/** @param {unknown} key @returns {boolean} */
export function isSharedDataKey(key) {
  if (typeof key !== 'string' || key.length === 0) return false;
  return SHARED_DATA_KEY_PREFIXES.some((p) => key === p || (p.endsWith(':') && key.startsWith(p)));
}

/**
 * True only for keys that are safe to push on the fast path — i.e. exactly
 * the 'mirror' state. 'deny' and 'mirror-filtered' both return false: the
 * former is never mirrored at all, the latter reaches the local mirror only
 * via the rescan + keepKey(), never via the global sync:notify channel.
 *
 * This is the gate every write-side notify and the listener's own
 * defense-in-depth check call. Its contract is unchanged from the
 * allowlist era: `brief:llm:*` pushes, `brief:<uid>:*` does not, credentials
 * and bookkeeping do not.
 */
export function isMirroredKey(key) {
  return classifyKey(key) === 'mirror';
}
