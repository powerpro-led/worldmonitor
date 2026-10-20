# Changelog

All notable changes to World Monitor are documented here.

## [Unreleased]

### Changed — sign-in

- **Sign-up is invite-only**, replacing the `worldmonitor-org-gate`
  GitHub allow-list hook. An admin creates each user in the org's Supabase
  project with the primary verified email on their GitHub account. The
  first GitHub sign-in (CLI, browser tab or VS Code panel) links to that
  user. Docs and comments updated.

### Fixed — sign-in

- **A refused sign-in no longer fails silently.** In a browser tab or the
  VS Code panel, a GitHub account nobody invited used to land back signed
  out with no message. It now shows "This account hasn't been invited…", or
  the provider's reason for any other OAuth error. `worldmonitor-local
  login` prints the same invite hint in place of the old "ask to be added to
  the GitHub org" text. The check uses the `signup_disabled` error code, not
  the message wording.
- **A refused VS Code sign-in no longer leaves a "just signed in" marker
  behind.** That marker could make a later, unrelated session be treated
  as a fresh sign-in.

## [2.13.19] - 2026-09-29

### Fixed — local mode

- **The Latest Brief carousel image route returned an error on every page**:
  a font file the image renderer needs wasn't included in the local install.
  It's now bundled, and the route was verified to render a real image.
- **A backend that found its usual port already taken could silently start
  on a different one**, with nothing telling the dashboard, VS Code, or the
  install's own status check — they kept pointing at the old port, where
  loopback is shared with every other account on the machine, so whatever
  answered there next was silently treated as "the backend." It now refuses
  to start and says clearly what happened instead.
- **A near-expiry sign-in could be treated as fully signed out at startup**,
  dropping the cached data credential a moment before the routine token
  refresh would have kept it valid. A failed check now retries once after
  refreshing before giving up.

## [2.13.18] - 2026-09-27

### Added — local mode

- **Latest Brief now works on a local install**: the magazine page ("Open" on
  the panel) is bundled into the local backend, reads the already-mirrored
  brief data, and is signed with a per-machine key derived from the local
  API token — the shared cloud signing secret never has to exist on an
  operator machine. Access is scoped to the signed-in operator's own briefs.
- **A plain browser tab's sign-in now reaches the backend too**: previously
  only the VS Code embed relayed a fresh sign-in (or token refresh) down to
  `~/.worldmonitor/session.json`; opening the dashboard directly at
  `http://127.0.0.1:46123/` never updated the backend's own session at all.
  Both paths now keep it in sync.

### Fixed — local mode

- **The Latest Brief "Open" link could point at a dead address**: it was
  pinned to a variable meant for the cloud's own notification composer;
  a stale local value from unrelated dev work broke the link with nothing
  listening there. Local installs now always use the address that's
  actually serving the page.
- **A reconnect's changelog catch-up could stall on a large key**, same
  shape as the local-sync fix in 2.13.17: it read fixed-size batches with no
  per-request timeout. Catch-up now sizes its reads by byte count and can
  actually cancel a request that's taking too long.

## [2.13.17] - 2026-09-27

### Fixed — local mode (every install)

- **Five health-variant panels and Temporal Anomalies were always empty
  locally**: the mirror's `health:` / `temporal:` deny prefixes, meant for
  health-check bookkeeping, also swallowed real datasets
  (`health:disease-outbreaks:v1`, `health:air-quality:v1`,
  `health:vpd-tracker:*`, `health:china-coverage:v1`,
  `temporal:anomalies:v1`). The deny is now scoped to `/api/health`'s own
  incident keys.
- **Local `/api/health` was permanently UNHEALTHY**: `seed-meta:*` wasn't
  mirrored, so every key with data graded `STALE_SEED`. Seed freshness rows
  are now mirrored (and pushed in real time).
- **A reconnect's changelog catch-up only ever read 1000 entries**: Upstash
  REST caps an XRANGE without COUNT at 1000, and that first page was treated
  as the whole backlog — a 10k-entry backlog took ~10 reconnect cycles to
  drain. Catch-up now pages until nothing newer remains.
- **A late catch-up read could overwrite a newer live-pushed value** (and
  mark it freshest): row writes are now stamped with when the read started
  and never replace a newer row.
- **The whole ~20 MB mirror was reloaded on every single row write**
  (including the sidecar's own write-through cache): reloads now happen at
  most every few seconds and only when mirror contents actually changed.

### Fixed — local mode (slow connections)

- **Full reconciliation could never finish on a slow link**: fixed 100-key
  chunks under a fixed 90s timeout meant one large key (~1.3 MB, e.g.
  `climate:air-quality:v1`) failed the same chunk every run and aborted the
  whole sync. Chunks are now sized by bytes (large keys read alone, with a
  size-scaled timeout), an unreadable chunk is skipped instead of aborting
  the run, timed-out requests are actually cancelled, and the 15-minute
  wall-clock cap is now a no-progress watchdog.
- **Keys deleted upstream were served forever** whenever a run didn't fully
  succeed: pruning now runs from the scanned key list right after the scan.
- **The 24h stale-mirror warning never fired** once any single row had been
  live-pushed: mirror age is now measured from the last complete full
  reconciliation.

### Fixed — cloud deploy (GCP)

- **~36 API routes (supply-chain, resilience, trade, sanctions, scenario,
  wildfire, …) had never worked on GCP**: the Nitric membrane caps worker
  streams at 300 and per-method route registration opened 519, so every
  route past the cap silently never registered ("Unable to get worker to
  handle request"). Each route now registers once via `route.all()`. GCP
  orgs must redeploy to pick this up.

## [2.13.16] - 2026-09-26

### Fixed — local mode

- **`catchUp()`'s watchdog punished a slow-but-working connection instead of
  a genuinely stalled one**: it was a flat 5-minute total-duration cap, not
  a stall detector — a real Windows field report's link processed ~901
  entries per 300s batch (~3/s) against a 1000-entry page, so every batch
  finished just short of done and got cut off, costing 10 reconnect cycles
  and 45 minutes to drain one backlog a single sustained connection could
  have finished in one pass. Now resets on every batch's own progress
  instead of racing a fixed deadline.
- **The on-disk sync cursor never advanced during live pushes, only during
  a reconnect's backfill**: the write side fired XADD and PUBLISH
  concurrently, so a live SSE frame had no changelog stream id to advance
  the cursor with even if the read side had wanted one. A healthy,
  long-lived connection's cursor silently froze at its last reconnect while
  data kept arriving correctly — a later restart then replayed everything
  the live loop had already applied. XADD now runs before PUBLISH so its
  stream id rides along in the push payload; the live loop advances and
  persists the cursor from it (guarded against two writers' independent
  round trips landing out of order).
- **A locally-computed cache value (e.g. the news-digest RPC's live RSS
  crawl) never survived a sidecar restart, even seconds after being
  computed**: it only ever lived in an in-process Map. Now write-throughs
  to a private on-disk table (separate from the read-only cloud-mirror
  table, which has no per-row TTL concept), read back — and honored against
  its original TTL, not served stale forever — before falling through to a
  fresh recompute.
- **The first real request after a cold start always paid a slow fetcher's
  full latency, every time it expired**: cachedFetchJson() now schedules a
  background refresh ahead of a cache entry's own TTL deadline (local-mode
  only — no effect on the cloud/Edge path, which already refreshes via its
  own cron seeders), so a live request almost never has to wait on the
  fetcher again after the very first cold start.

### Fixed — cloud deploy (GCP, biovita)

- **7+ self-calling seed scripts (news-digest, rpc-warmpings, classify,
  insights, resilience-scores, military-maritime-news, service-statuses)
  had been failing on every invocation since ~2026-09-17**: a GCP org's
  RPCs sit behind a Google-managed API Gateway that requires an API key on
  every call by default — nobody had ever created one, and no error
  surfaced anywhere that would have shown it (Cloud Scheduler only reports
  the HTTP-level result, not what happened inside the container). Two
  scripts (military-maritime-news, service-statuses) were separately found
  missing the `API_BASE_URL` override every sibling warm-ping seeder
  already supports. `deploy-org.reusable.yml`'s env heredoc now carries the
  new `GCP_API_GATEWAY_KEY` / `API_BASE_URL` secrets through so a future
  org deploy doesn't silently drop them again.

## [2.13.15] - 2026-09-25

### Fixed — local mode

- **The real-time push channel (`sync-listener`) never actually connected,
  ever — every "idle 90s — proactive reconnect" in the log was silently
  masking a handshake that hung forever, not a real idle disconnect**: a
  real field report traced this to `local-api-server.mjs`'s `ipv4Fetch`
  wrapper (the global `fetch` replacement every outbound sidecar request
  goes through), which buffered a response and only resolved on the
  underlying socket's `'end'` event. A Server-Sent Events subscription
  never ends while connected, so that promise could only ever settle via
  the listener's own idle timer aborting it — which the log then recorded
  identically to a genuine idle timeout. `ipv4Fetch` now resolves as soon
  as headers arrive, with a streamed body (`Readable.toWeb`), matching real
  `fetch()` semantics — the shape `sync-listener.mjs` already expected of
  `response.body.getReader()` on the calling side; nothing there needed to
  change. This is why every short-TTL panel (markets, crypto, prediction
  markets, climate anomalies, cross-source signals, supply-chain real-time
  pressure, and more) was effectively permanently empty: the periodic full
  resync (every 6 hours) was the only path that ever reached local Redis,
  and most of the affected keys' TTLs are measured in minutes.
- **Once the push channel could finally connect, a large backlog could
  never actually be caught up**: `catchUp()`'s backfill read one changelog
  entry at a time, awaiting a real network round trip per entry — a
  ~10,000-entry backlog (exactly what a channel that has never connected
  accumulates) took well past the 5-minute catch-up watchdog to process,
  which aborted it before persisting any progress; since the underlying
  stream keeps growing while catch-up runs, a consumer slower than the
  sustained write rate could never finish, so every reconnect just repeated
  the same abandon-and-retry cycle against an ever-larger gap. Reads are
  now pipelined in batches of 100 via Upstash's pipeline endpoint (matching
  this codebase's existing batch-size convention for that API), with
  `keepErrors: true` so one bad key in a batch (a `WRONGTYPE`, or one that
  vanished between the changelog write and the read) can't take the rest of
  that batch down with it — the same per-key fault isolation the old
  one-at-a-time loop had for free. Confirmed live: a real write now lands
  in the local mirror within tens of milliseconds of the cloud write, and a
  connection that used to cycle every ~90 seconds has run for 10+ minutes
  without a single watchdog trip.

## [2.13.14] - 2026-09-25

### Fixed — local mode

- **The news digest could drop ALL categories at once on a higher-latency
  local network, even when some had already loaded**: a real field report
  measured a cold-cache digest fetch taking 53s end to end. The client-side
  fetch had an 8s `AbortSignal` timeout — tuned for the sub-second feed
  fetches of a datacenter network (matches the server's own Vercel-tuned
  defaults) — which fired well before the server could ever respond,
  logging `TimeoutError: signal timed out` and losing every category the
  server would have delivered a few seconds later. In sidecar/local mode
  the client timeout is now 60s, and the sidecar sets its own local-tuned
  defaults for the three server-side `NEWS_*` budgets (documented,
  `.env`-overridable, but blank by default — nobody hand-tunes these on a
  fresh install) unless the operator has already set them. Production
  (Vercel Edge, bound by its own 25s platform ceiling) is unaffected.
- **Latest Brief showed a red 503 retry state on every local install,
  forever**: `BRIEF_URL_SIGNING_SECRET` is a cloud-only secret no
  local/sidecar deployment ever has, so this was a permanent per-install
  state being reported as a transient outage. `/api/latest-brief` now
  returns `200 { status: 'unavailable' }` for this case (still logged
  server-side for a real cloud misconfiguration to be caught), and the
  panel renders the same calm empty state `OrefSirensPanel` already uses
  for its own permanent `configured: false` case.
- **The sidecar's own `/api/llm-health` endpoint could still false-negative
  a healthy provider on a slow network**: its probe timeout is a
  standalone duplicate of `server/_shared/llm-health.ts`'s (this file is
  bundled independently and can't import the .ts module) — a duplicate the
  last bump of the source of truth (5s → 15s, plus a retry and an
  asymmetric cache TTL) missed entirely, since that fix's own field
  verification exercised a different call path. Bumped to match.
- **The VS Code dashboard's in-page GitHub sign-in could complete
  successfully and then immediately look signed-out again**: that flow's
  identity (`custom:github-bridge`) resolves to a *different* Supabase
  user id than `worldmonitor-local login`'s (plain `github` provider) for
  the exact same real GitHub account — confirmed live. The reconcile logic
  that adopts the standalone backend's session on load saw the id mismatch
  and dutifully overwrote the freshly-established session with
  `session.json`'s other identity, one page load after the redirect
  landed. A `sessionStorage` flag now marks "a fresh in-page sign-in just
  completed" across that redirect so reconcile trusts it outright instead
  — without touching the intentional "a `login` as a different operator
  should take effect" behavior for the general case.
- **The dashboard's own session now also flows back down to the standalone
  backend**: signing in from the panel used to update only the browser's
  session, leaving `~/.worldmonitor/session.json` untouched — the CLI,
  MCP, and the backend's own refresh loop never learned about it. Both a
  fresh sign-in and every later token refresh now relay the session to
  `session.json` through the same postMessage bridge GitHub sign-in
  already uses.
- **The sign-in button gave no feedback while the multi-step OAuth handoff
  (VS Code's own GitHub session → ticket → redirect chain) was in
  progress** — a real test called this out as looking dead. It now shows a
  disabled state with a small spinner until the page navigates away (or
  the flow fails and it resets).

## [2.13.13] - 2026-09-24

### Fixed — local mode

- **The AI-settings Paste button silently did nothing inside the VS Code
  embed**: `navigator.clipboard.readText()` inside the dashboard iframe is
  always a `NotAllowedError` there — not a `Permissions-Policy` gap (the
  iframe's `allow` list already includes `clipboard-read`), but a VS Code
  webview host boundary: the Clipboard API's permission check is only ever
  granted to the host's own top-level webview document, never to a nested
  cross-origin iframe loading real HTTP content underneath it. The Paste
  button now relays its read through the same `postMessage` bridge GitHub
  sign-in already uses, running `vscode.env.clipboard.readText()` in the
  extension host instead, which has no browser permission model to hit.

## [2.13.12] - 2026-09-24

### Fixed — local mode

- **A session refresh timeout could permanently invalidate the operator's
  login, and the backend would keep retrying the now-dead token forever**:
  a real Windows field report caught the exact sequence live —
  `refreshOperatorSessionOnce()`'s own 15s `AbortSignal` fired ("The
  operation was aborted due to timeout"), and the very next tick got back
  `refresh_token_already_used`: Supabase had already processed and rotated
  the timed-out request server-side, but the response (or this file's own
  write of it) never landed locally in time, so the rotated token was never
  persisted — no forceful process kill needed, an ordinary network hiccup
  on one request is sufficient. Confirmed the same failure recurring
  identically across 3 consecutive 15-minute ticks: once a refresh_token is
  dead, retrying it can never succeed. The loop now recognizes
  `refresh_token_already_used`/`invalid_grant` as terminal and stops
  retrying that exact token until a fresh `login` supplies a new one,
  instead of hammering Supabase with a dead credential every 15 minutes
  indefinitely.
- **`sync-listener`'s own by-design idle-timeout reconnect was
  indistinguishable from a real connection failure in the logs**: a real
  Windows field report's full-log audit (11 boot cycles) found 99.3% of
  `connection lost — reconnecting` lines were this file's own 90s idle
  timer firing exactly as designed (`IDLE_TIMEOUT_MS`'s own comment
  explains why); genuine failures (ECONNRESET, DNS resolution) were only
  0.7%, buried in the noise. The idle-triggered abort is now tagged and
  logged at `console.log` as the routine reconnect it is; a real error
  still logs at `warn`. Also stopped ratcheting the exponential reconnect
  backoff up during purely idle periods — an idle timeout isn't a
  repeated-failure signal any more than a clean disconnect is, so it now
  resets `attempt` the same way.
- **The LLM-availability probe's 5s timeout produced false "unreachable"
  verdicts on a real network, silently gating a working provider off for a
  full minute**: a real Windows field report measured the exact same probe
  (through the sidecar's SSRF-checking fetch wrapper) taking 1.7s-9.1s
  across four consecutive real calls — three of four over 5s — while every
  one eventually returned HTTP 200. This is the second time this exact
  class of bug has hit this file (2026-09-01: 2s was too short for a VPN
  path). Bumped to 15s, added one retry before a negative verdict, and gave
  a negative result a much shorter cache TTL (10s vs 60s) than a positive
  one, so a future slow network doesn't need a third manual timeout bump.
- **`/api/oref-alerts` returned 503 for the permanent, by-design "no relay
  configured" case in local mode, indistinguishable from a real relay
  outage**: the response already carried `configured: false`, but the
  frontend's `fetchOrefAlerts()` short-circuits on `!res.ok` before ever
  reading the body — so a non-2xx status hid that signal entirely, on top
  of being exactly what a browser flags red in its own console/network
  panel regardless of the body. Never-configured now returns 200 (this is
  a normal, successfully-answered "there is no data here", not an error),
  reaching the frontend's own already-correct `configured` branch instead
  of its generic HTTP-error fallback. An actually-configured relay having a
  bad moment still gets 503.
- Vercel Analytics' `inject()` call (which loads
  `/_vercel/insights/script.js`, a path only Vercel's own edge middleware
  serves) no longer runs in sidecar-backed mode — it 404s on every local
  install, one of several "why is this red" false alarms a real Windows
  field report found in the console right after the wm-session 503 fix.

## [2.13.11] - 2026-09-24

### Fixed — local mode

- **A plain browser tab bookmarked at the local backend's own
  `http://127.0.0.1:46123/` — the documented primary way to use this
  product — was never recognized as sidecar-backed by any client-side
  check**: `isSidecarBackedRuntime()` only checked for the Tauri desktop
  app's globals or the VS Code embed's `__wmVsCodeApi` shim; neither exists
  for a bare bookmarked tab. Every caller (wm-session's anonymous cookie
  mint, this file's own persistent-cache gate, Panel's storage-key scoping,
  mirror-key-hints) silently treated that operator's session as a plain
  cloud web app instead. The backend now injects
  `window.__WM_RUNTIME_CONFIG.mode` into every document it serves
  regardless of how the client got there, and `isSidecarBackedRuntime()`
  checks it too. Found via a real Windows field report: `POST
  /api/wm-session` kept 503ing in local mode (no `WM_SESSION_SECRET` is
  ever configured there) because `ensureWmSession()` never knew to skip
  it, flooding the console with errors that looked like an auth failure.
  `ensureWmSession()` now short-circuits in sidecar-backed mode instead —
  that cookie exists to identity-scope rate limiting on the shared cloud
  service, meaningless for a single operator's own machine, which already
  authenticates every request via the separate local-api-token scheme.

### Changed — local mode

- Session-refresh failures (`~/.worldmonitor/session.json` going stale
  across a restart) now log the response body, not just the HTTP status —
  a real Windows field report saw a session get permanently stuck EXPIRED
  across multiple restarts with nothing but "HTTP 400" to diagnose from.
  Not yet root-caused (Supabase refresh-token rotation racing an
  ungraceful Windows process kill is the leading theory, unconfirmed); this
  is diagnostic groundwork for the next occurrence, not a fix.

## [2.13.10] - 2026-09-24

### Fixed — local sync (Windows)

- **v2.13.9's WAL fix did not fix the actual problem — the mirror still
  could not refresh, 6/6 rename failures, identical to v2.13.7/v2.13.8**: a
  real Windows field report disproved the WAL theory directly, by inspecting
  the live file's own SQLite header (rollback-journal mode, never WAL — no
  `-wal`/`-shm` files existed) while the rename still failed every time, and
  then isolated the true constant condition with a controlled test: stopping
  the long-lived backend process — and changing nothing else — made an
  otherwise-identical rename succeed instantly, with zero retries needed.
  The real cause was simpler than either of the first two fix attempts
  assumed: Windows will not rename or delete a file that any process still
  has open, for as long as that handle exists — not a brief, winnable race,
  a standing condition, regardless of journal mode. Rather than chase a
  third theory about exactly why the handle lingers, `local-sync.mjs`'s
  periodic full rescan no longer builds a scratch file and renames it into
  place at all — it now upserts directly into the live `local-cache.db`,
  the same way `sync-listener.mjs`'s real-time push already does, so there
  is nothing left to rename. A conditional `WHERE excluded.synced_at >=
  kv_cache.synced_at` on the upsert protects a key the real-time push
  already refreshed during this scan from being reverted to the older
  scanned value (replacing the old design's separate post-build merge
  pass), and a single `synced_at` watermark delete after each run prunes
  whatever the run didn't touch (removed upstream, or newly filtered out) —
  no per-key tracking needed. v2.13.9's WAL fix (forcing rollback-journal
  mode in `sync-listener.mjs`) stays; it was a real, independent hazard in
  its own right even though it wasn't this bug's cause.

## [2.13.9] - 2026-09-24

### Fixed — local sync (Windows)

- **The local mirror (`local-cache.db`) could never actually refresh on
  Windows after the first sync — every periodic rebuild's rename hit EPERM,
  6/6 attempts, exhausting v2.13.7's retry ladder every single cycle, on two
  versions running**: `sync-listener.mjs`'s per-message `upsertRow()` set
  `PRAGMA journal_mode = WAL` on the live file on every write to avoid
  blocking a concurrent reader — but `journal_mode` is a property of the
  database file itself, not the connection, so it stuck across every future
  opener, including the periodic rebuild's own rename target. A WAL
  database's `-shm` companion file is memory-mapped, and Windows refuses to
  rename or delete a file that is still memory-mapped by any process — not
  a brief, winnable timing race the way the retry ladder assumed, but a
  standing condition no amount of retrying could clear. Fixed by forcing
  `DELETE` (rollback-journal) mode instead, which a closed handle actually
  releases on Windows; an already WAL-tainted file self-heals the moment
  this function next writes to it, no migration needed. Found via two
  consecutive real Windows field reports (v2.13.7 and v2.13.8) reproducing
  the identical 6/6 failure under identical conditions.
- **The sync failure-cleanup handler could itself crash with an uncaught
  exception, replacing the intended `FATAL:` log line with a raw Node
  stack**: `local-sync.mjs`'s top-level `catch` discarded its scratch file
  with a bare `fs.rmSync(SQLITE_TMP_PATH, { force: true })` — `force: true`
  silences ENOENT (already gone) but not EBUSY/EPERM (still open), which a
  second, overlapping sync run sharing the same fixed `local-cache.db.tmp`
  path could trigger. Wrapped in try/catch, and the scratch path is now
  suffixed with the run's own PID so two overlapping runs (a slow run still
  in flight when the next scheduled interval fires, or a child orphaned by
  a backend restart) can no longer step on the same file at all. Found via
  a real Windows field report reproducing the overlap on v2.13.7.

## [2.13.8] - 2026-09-23

### Fixed — installer (Windows)

- **Upgrading while the backend was running could fail and leave the
  install directory half-deleted, with no way to stop the backend or retry
  short of manual `schtasks`/`Stop-Process` intervention**: `install.ps1`
  replaced an existing install with `Remove-Item -Recurse -Force $AppDir`,
  which walks and deletes file-by-file and aborts mid-walk the moment it
  hits a locked handle — Windows refuses to delete an open file, unlike
  POSIX `rm -rf` (why macOS/Linux never hit this). The backend's Scheduled
  Task holds `vscode-extension\sidecar\local-cache.db` open for as long as
  it runs, so any upgrade attempted without stopping it first could abort
  with `api\`, `dist\`, `node_modules\`, `scripts\` (including the CLI
  itself) already gone. Found via a real Windows field report upgrading
  v2.13.6 -> v2.13.7. Fixed two ways: the installer now stops the running
  backend (Scheduled Task + kill-by-port) before touching the install dir,
  and the replacement itself now renames the old dir aside before deleting
  it rather than deleting in place — a directory rename is a single
  metadata operation that can't partially fail the way a recursive delete
  can, so a locked file can no longer corrupt a live install. As a side
  effect, the backend now also actually restarts on every Windows upgrade
  (setup.ps1 re-registers and runs the task at the end regardless).

### Fixed — installer (all platforms)

- **Every upgrade silently discarded the synced local mirror
  (`local-cache.db`), forcing a full resync (~1h against Upstash) for no
  reason**: both `install` (macOS/Linux) and `install.ps1` (Windows) only
  ever preserved `.env` across an upgrade — `local-cache.db` lives next to
  it purely because that's where the release bundle happens to unpack, not
  because it's version-specific data, but it was wiped along with everything
  else on every reinstall. Both installers now save and restore it the same
  way they already do `.env`.

### Docs

- `INSTALL.md` no longer implies a global `worldmonitor-local` CLI shim
  exists on either platform — neither installer ever puts it on `PATH`;
  the correct invocation is `node scripts/worldmonitor-local.mjs <cmd>`,
  which every runnable example in the doc already used except three prose
  mentions, now consistent with the rest.

## [2.13.7] - 2026-09-22

### Fixed — local sync (Windows)

- **Windows local-sync mirror only ever wrote successfully once, then
  FATALed on every subsequent sync**: the rename that atomically swaps in
  a freshly-rebuilt mirror failed with `EPERM` on Windows whenever
  `sidecar-cache.ts`'s reader happened to hold the file's Windows HANDLE at
  that instant — SQLite's win32 VFS doesn't open with `FILE_SHARE_DELETE`,
  a restriction POSIX rename doesn't have. Local data was effectively a
  one-time snapshot on Windows, growing staler with every sync attempt.
  Fixed with a short retry ladder (50-800ms) around the rename, and a
  louder failure message than the previous silent FATAL. Found via a real
  Windows field report on v2.13.6.

### Fixed — cloud deploy (GCP, biovita/mosiq)

- **Cloud Run instances never scaled to zero, driving most of a GCP org
  deploy's daily cost regardless of `min-instances: 0`**: Cloud Run v2's
  `cpu_idle` setting silently defaults to `false` ("CPU always allocated")
  the moment any resource (cpu/memory) limit is specified — a documented
  GCP API quirk, not something Nitric sets explicitly either way, so every
  Nitric-deployed Cloud Run service hits it. `deploy-org.reusable.yml` now
  runs `gcloud run services update --cpu-throttling` against every service
  a deploy creates, reverting to normal per-request CPU billing.
- **`queue-worker`'s scenario-queue check blocked for 30s on every empty-
  queue Cloud Scheduler tick, every minute, regardless of any actual
  work**: `scenario-worker.mjs`'s `BLMOVE` timeout was tuned for the
  always-on Railway service (where blocking is free); the GCP one-shot
  path now uses a 1s timeout and skips the trailing idle-sleep.
- **`seed-positive-events` failed 93% of the time at Cloud Run's 60s
  timeout**: 6 sequential GDELT calls had no retry-budget override,
  so a single unlucky query's default retry budget (150s+ worst case)
  could exhaust the whole request on its own. Capped retries per call and
  added an overall 50s deadline to the query loop.

## [2.13.6] - 2026-09-21

### Security — install

- **Windows login opened a truncated OAuth URL, dropping `redirect_to`**:
  `openBrowser()` shelled out via `cmd /c start '' <url>` on Windows.
  `execFileSync` passes the URL as one argv entry, but `cmd.exe` re-parses
  everything after `/c` with its own command-line rules regardless — an
  OAuth authorize URL's `&` between query params was read as cmd's command
  separator, silently truncating the URL at the first `&` (dropping
  `redirect_to` and scopes) and executing whatever followed as further
  commands — a real command-injection surface via any URL passed to
  `openBrowser()`, not just a broken login. GoTrue fell back to its Site URL
  instead of the CLI's loopback callback, so `login` just timed out.
  Fixed by handing the URL to rundll32's URL protocol handler instead,
  which does no command-line re-parsing. macOS/Linux were never affected
  (`open`/`xdg-open` don't route through a shell for this). Verified live
  on real Windows hardware.

### Added — docs

- **`INSTALL.md` now documents connecting an AI agent via MCP** — a
  `claude mcp add` command for Claude Code and a `config.toml` snippet for
  Codex CLI, both against the backend's own loopback MCP server
  (`api/mcp/handler.ts`, no Convex/Upstash/quota locally).
- **New `worldmonitor-mcp-usage` Skill**, shipped inside the release bundle
  at `.claude/skills/worldmonitor-mcp-usage/SKILL.md` (Claude Code
  auto-loads it; Codex users paste its body into their own `AGENTS.md`).
  Maps all ~40 MCP tools by domain, explains the six ready-made prompts
  (`country-briefing`, `energy-shock-watch`, `market-open-prep`,
  `conflict-pulse`, `route-risk-check`, `freshness-audit`),
  `describe_tool`/JMESPath usage habits, and how to tell degraded/stale
  tool responses from real data.

### Fixed — settings

- **Cloud admin panel had no field for ACLED's preferred credentials**:
  the backend has preferred auto-refreshing `ACLED_EMAIL`+`ACLED_PASSWORD`
  OAuth over the static `ACLED_ACCESS_TOKEN` (which expires in 24h with
  nothing to refresh it) for a while, but the admin panel's own secret
  list never followed — there was no way to enter email+password through
  it. Added both fields.

## [2.13.5] - 2026-09-21

### Fixed — install

- **The printed install-success commands used a relative path**: `setup.sh`'s
  final "Done." block told the user to run `node
  scripts/worldmonitor-local.mjs login`/`status`/`restart`/`uninstall` with
  no `cd` instruction and no absolute path. Copy-pasted from wherever the
  user's shell actually was — which is never `~/.worldmonitor/app` right
  after a `curl | sh` one-liner, since that only changes the piped
  subshell's own cwd, not the parent shell's — that failed with `Cannot find
  module`. `INSTALL.md` itself already documented this correctly two
  different ways; the CLI's own live-printed instructions disagreed with the
  doc it ships next to. Fixed with an explicit `cd $SCRIPT_DIR` line.

## [2.13.4] - 2026-09-20

Two more installer bugs found in the same clean-install re-test pass, plus a
first-install service-registration race.

### Fixed — install

- **`setup.sh`'s org.env prompt could write a corrupted Supabase URL/key**:
  `prompt_required()`'s empty-input retry message was a plain `echo` on
  stdout, inside a function whose output every call site captures via
  `$(prompt_required ...)` — a user who hit Enter blank even once before
  entering the real value got that retry message captured into the result
  ahead of it, writing a literal multi-line
  `"    (required)\n<real value>"` into `.env`. Also likely explains the
  original "nothing happens when I type the value and hit enter" report —
  probably never stuck, just silently advancing with the message eaten into
  the first field. Fixed by sending it to stderr, matching `read -p`'s own
  prompt.
- **The same prompts' labels never rendered**: `read -p`'s own decision on
  whether to display its prompt text depends on bash's internal
  terminal-detection heuristic — the third surprise from that class of thing
  in this one function today. Sidestepped it entirely: the label is now
  printed directly to the fd already confirmed to be the real terminal,
  followed by a bare `read`.
- **First-install service registration could silently not take**: writing a
  fresh launchd plist immediately followed by bootstrapping it is a timing
  race that can leave the job genuinely unloaded even though `launchctl
  bootstrap` itself reports success — the only signal was a passively-worded
  "not answering yet" that read like ordinary startup lag. `cmdInstall` now
  retries registration once before reporting, with an explicit log line
  either way.

## [2.13.3] - 2026-09-20

Second release-blocking installer fix found in the same clean-install
re-test pass, right behind 2.13.2's.

### Fixed — install

- **The org.env setup prompt was unreachable via the documented
  `curl -fsSL … | sh` one-liner**: `setup.sh`'s interactive-terminal guard
  checked stdin (`[ ! -t 0 ]`), but under that one-liner stdin IS the curl
  pipe itself, not the user's terminal — the guard fired, and `read` hit an
  immediate EOF, for every genuinely new user with no pre-existing
  `org.env`, regardless of how interactive their real terminal was.
  `--config`/`$WM_ORG_ENV` were the only way past it, and both need
  org-specific values a first-timer doesn't have yet. Fixed with the
  standard fix for this exact pattern: prompts now read from `/dev/tty`
  (the controlling terminal, independent of stdin) instead of stdin.
  `setup.ps1`/Windows was unaffected — `irm | iex` doesn't redirect the
  console's stdin the way `| sh` does.

## [2.13.2] - 2026-09-20

Release-blocking installer fix, plus a local-dev VS Code sign-in fix found
while rehearsing against a local Supabase stack.

### Fixed — install

- **`install` crashed on every fresh macOS/Linux install under a UTF-8
  locale** (the default for macOS Terminal): two `$VAR` expansions
  immediately followed by a literal ellipsis (`$NODE_VERSION…`,
  `$APP_VERSION…`) with no brace delimiter got their non-ASCII byte absorbed
  into the variable name, and `set -euo pipefail` aborted on the
  now-undefined name before anything installed. Invisible on an upgrade
  (the prior `app/` stayed in place after the abort) and invisible under
  C-locale CI — only a genuinely clean install exposed it. Both expansions
  now braced.

### Fixed — local dev

- VS Code's GitHub sign-in could blank the dashboard webview (an ngrok
  `frame-src` CSP violation) when the local backend's `.env` pointed at a
  local Supabase stack instead of the cloud project: a stale sidecar-process
  env cache, a missing GoTrue redirect-URL allow-list entry, and the
  extension's CSP not knowing a local stack's custom OIDC bridge issuer can
  live behind a separate tunnel origin. Fixed without hardcoding — the
  sidecar now reports its own configured tunnel origin and the extension
  trusts it dynamically.

## [2.13.1] - 2026-09-19

Everything the first real Windows install (Win11, Chinese locale, non-admin)
and the first real operator sign-in surfaced. **Upgrade + re-run the org's
cloud deploy** — two of the fixes need the deploy (a migration and a deploy
step), not just the bundle.

### Fixed — install

- **`install.ps1` failed on every fresh Windows machine**, three ways:
  `%USERPROFILE%\.worldmonitor` was never created (first `Move-Item` died);
  the release `.sha256` was read as a `byte[]` on PowerShell 5.1 (GitHub
  serves it as `application/octet-stream`) so every install ended in
  "bundle checksum mismatch"; and the Scheduled Task XML had no `<UserId>`,
  which needs administrator rights to register (拒绝访问). All three fixed.
- `schtasks`/`netstat` output is decoded by the console's code page (Chinese
  errors no longer render as `????`); `install` waits up to 20 s for the
  backend before printing, so the `status` right after isn't a false DOWN;
  `setup.ps1`/`setup.sh` say "pass `-Config`" instead of crashing when run
  without a terminal and without `org.env`.
- Docs now list **both** Supabase redirect URLs the operator must allowlist:
  `http://127.0.0.1:46124/callback` (CLI login) and
  `http://localhost:46123/dashboard.html?embed=vscode` (sign-in inside VS Code).

### Fixed — sign-in

- **The invite gate (`worldmonitor-org-gate`) denied every GitHub sign-up**
  with "No GitHub identity found on this sign-up attempt". The
  before-user-created payload carries `identities: []`; the login is in
  `user_metadata`. Fixed; the deny branch now logs the payload shape.
- **Operator bearer tokens looked anonymous everywhere** — WM Analyst said
  "Sign-in or API key required" to a signed-in operator with their own
  OpenRouter key. `SUPABASE_JWT_PUBLIC_JWK` was never provided, on the
  operator machine nor by the cloud deploy. Local backend now verifies via
  GoTrue; the cloud deploy fetches the project's public ES256 key at deploy
  time (no new secret).

### Changed — your settings work locally, as you

- **Notifications, alert rules, preferences and followed countries now work
  in the local bundle** ("Failed to load notification settings" is gone).
  The backend accesses these per-user rows with the operator's own JWT under
  row-level security — migration `20260919120000` grants `authenticated` the
  table access that activates the own-row policies. No service-role key is
  ever on an operator machine. Notification *delivery* remains the org's
  cloud pipeline.
- The VS Code embed no longer mints anonymous `wm-session` tokens (it never
  needed them); `api/*` rate limits and the direct-LLM daily quota are off in
  local mode, where there is no shared spend to cap and no Redis write
  credential to count with. Console/log noise from both is gone.

## [2.13.0] - 2026-09-07

World Monitor becomes a **multi-tenant platform**. The repo devs operate an
isolated instance per organisation (its own Supabase project, its own Upstash
database, its own cloud deploy). Each org's Upstash is the single source of
truth for that org's dashboard state; the downloadable backend is a pure
**read-only mirror** of it — it does no data-source fetching and holds no
data-source keys.

This supersedes the per-operator control panel that earlier 2.13.0 drafts
carried (`settings.html` Backend section, `/api/local-config`, in-panel GitHub
sign-in, first-run redirect) — all removed (see **Removed**). Operators go from
~27 keys to one.

### Config broker — one login, everything else brokered

- **`local-config` Supabase Edge Function** (`supabase/functions/local-config`,
  `verify_jwt: true`). It reads the caller from their JWT, confirms they still
  exist and are not banned in that org's project, and returns
  `{ upstashUrl, upstashReadonlyToken, appDomain }`. One shared **read-only**
  token per org — never a per-user token, never a write token.
- **The local backend caches the broker response in `~/.worldmonitor/config.db`
  and re-fetches it hourly** (`vscode-extension/sidecar/local-config-broker.mjs`).
  A `401`/`403` from the broker, or a `SIGNED_OUT`, drops the cached credential —
  so removing someone from the org (ban or delete their Supabase user)
  propagates within the hour. For the brokered keys the cached copy outranks
  `.env`, so a stale Upstash token in a pre-2.13 `.env` can no longer shadow
  the broker and silently defeat revocation.
- **`worldmonitor-local login`** (loopback PKCE, `local-login.mjs`) is again the
  sign-in path; it seeds the broker cache immediately after the session lands.
- **`org.env` shrinks to two public values** — `VITE_SUPABASE_URL` +
  `VITE_SUPABASE_PUBLISHABLE_KEY`. That is the whole bootstrap: a fresh backend
  only needs to know *which* org's Supabase to authenticate against. The Upstash
  REST URL + read-only token stay accepted but optional (a manual cache
  primer); no write credential is ever collected. See `scripts/release/org.env.example`
  and `scripts/release/SECURITY.md`.

### Two-tier keys

- **Org-admin tier — the ~26 data-source keys** (ACLED, FRED, Finnhub,
  AISStream, FIRMS, Brave/Exa/SerpAPI, …) live only in that org's Supabase, in a
  new **`pipeline_config`** table (`{ key, value, updated_at }`, RLS: rows are
  writable only when `app_metadata.wm_admin` is true, service-role bypass for
  the worker). They are read only by that org's cloud worker, which hydrates
  them into its process env at startup and every 5 minutes. They never touch an
  operator's machine.
- **Per-operator tier — the LLM key only.** A new **AI** tab in the dashboard's
  Unified Settings (gear icon → Settings; VS Code embed only) sets
  `OPENROUTER_API_KEY` / `GROQ_API_KEY` / `OLLAMA_API_URL` / `OLLAMA_MODEL`.
  `GET/PUT /api/local-llm-config` persists to `config.db` (survives the
  launchd/Scheduled-Task restarts the backend runs under) and mirrors to
  `process.env` live — no restart. Secrets are never sent back to the browser
  (GET reports `{ set }` only); a per-secret **Clear** button is the only way to
  unset one. The LLM status dot now also shows in the embed and distinguishes
  "no provider configured" from "LLM offline"; clicking it opens the AI tab.
  With no provider configured, chat returns a clean `llm_unavailable` and
  summaries fall back to the browser path.

### Cloud admin panel

- **`settings.html` is removed from the operator bundle** (pruned from the
  staged `dist/` in `build-release-bundle.mjs` by a fixpoint over the real chunk
  graph — a name match would have caught shared chunks). It is now served only
  by the shared Vercel `dist/` build; one build serves every org.
- Behind a **GitHub-login gate that checks `app_metadata.wm_admin`**. The admin
  first enters their org's Supabase URL + publishable key once (kept in
  `localStorage`, on a Supabase client fully separate from the dashboard's own
  auth session). They then edit four key categories — economy, markets,
  security, tracking — writing straight into that org's `pipeline_config` with
  their own session (RLS-enforced; no new SQL). The `ai` category is
  per-operator and not shown here. Presence of a key is read; its value never
  is.

### `github-identity-bridge`

- **The bridge is per-org infrastructure, deployed by a dedicated
  `org-provisioning` repo — not by this one.** An org is one Supabase project
  plus whichever of `platform` / `worldmonitor` it wants, independently; the
  identity bridge is needed by both, so it lives in neither. `worldmonitor` no
  longer carries a vendored copy or a bridge migration, and `deploy-org.yml` no
  longer deploys it — provisioning runs `org-provisioning/deploy.sh
  <project-ref>` once, before any app.
- **Its issuer is derived at runtime.** VS Code GitHub sign-in
  (`auth-provider.ts`) builds the Edge Function URL from `getSupabaseUrl()`
  instead of a hardcoded project ref, so no org's project bakes into `dist/`.

### Read-only mirror — denylist, not allowlist

- The sync layer's `SYNC_PREFIXES` allowlist is replaced by
  `classifyKey(key) → 'deny' | 'mirror' | 'mirror-filtered'`
  (`scripts/shared/sync-domains.mjs`). **A brand-new key now mirrors by
  default** — no more "panel X broke because nobody added the prefix."
- **Denied:** secrets/tokens/OAuth, `rl:` / `lock:` / `idempotency:` /
  `session:` / `*:cursor`, the live worker queue (`forecast:simulation-task*`),
  and internal bookkeeping (`story:`, `wm:`, `cache:`, `digest:`, `seed-meta:`,
  `baseline:`, `health:`, …). **`brief:` is `mirror-filtered`** — each
  operator's mirror gets only their own briefs (closes the cross-operator brief
  leak class).

### Org-neutral bundle

- **`dist/` is built with `VITE_SUPABASE_*` unset**, so no org's Supabase
  project is baked into the JS. `supabase-client.ts`'s `readEnv()` reads
  `window.__WM_RUNTIME_CONFIG` first, falls back to `import.meta.env` — the
  cloud web app is unchanged.
- **The standalone backend injects `window.__WM_RUNTIME_CONFIG`** (Supabase URL
  + publishable key, from its own `.env`) into every HTML document it serves,
  ahead of the app's module scripts. `<` is escaped so a value can't break out
  of the `<script>` element.
- `build-release-bundle.mjs` refuses to ship a bundle that contains a real
  `.env` or `org.env`.
- `APP_DOMAIN` is still baked at build time (non-secret, cosmetic for a
  loopback dashboard). A fully domain-neutral artifact is tracked as follow-up.

### One-command install + bundled runtime

- **`curl -fsSL <release>/install | sh`** (macOS/Linux) /
  **`irm <release>/install.ps1 | iex`** (Windows). A thin bootstrap fetches and
  SHA-256-verifies a pinned Node (`v22.23.2`) into `~/.worldmonitor/runtime/`,
  fetches and verifies the one universal bundle into `~/.worldmonitor/app/`
  (a sibling dir, so app upgrades don't re-download Node), runs `setup.{sh,ps1}`
  on that runtime, and registers the service.
- **Slim backend `package.json`** (5 runtime deps) — `npm ci --omit=dev` is now
  ~39 packages / ~19 MB / ~1 s (was 736 / ~1.2 GB / ~5 min). `node_modules` is
  not shipped.
- **`.github/workflows/release.yml`** builds and publishes the whole bundle on a
  `v*` tag with only the default `GITHUB_TOKEN` (Model B means no repo secrets
  in the build).
- No Desktop launcher — open the local dashboard (`http://127.0.0.1:46123/`)
  in a browser directly; first-run config is `--config org.env` or the
  installer prompt, and sign-in is `worldmonitor-local login`.

### Cloud pipeline — infrastructure (scaffold; not yet run against the cloud)

- **`ais-relay.cjs` is being decomposed.** 26 of its 28 always-on seed /
  warm-ping loops are now standalone `scripts/seed-*.mjs` crons on Cloud
  Scheduler cadences. The AIS WebSocket ingest becomes **one shared service
  across all orgs** (public vessel data) writing to a shared "AIS results"
  store that each org bridges into its own Upstash
  (`scripts/sync-ais-results.mjs`, every 2 min). The Telegram MTProto poller
  becomes a per-org `scripts/seed-telegram.mjs --once` job (every 5 min,
  concurrency-1 Redis lock). End state: **zero pinned instances per org.**
- **Multi-org deploy pipeline** — `deploy/orgs/<org>.yml` per-org config, a
  `nitric.<org>.yaml` generator, `.github/workflows/deploy-org.yml`
  (`workflow_dispatch(org)` + per-org GitHub Environments for secret isolation),
  and the `pipeline_config` → worker-env hydration loop.
- All of the above is wired but **has never been deployed to the cloud target**;
  each org still runs its own relay in the meantime.

### Removed

- **Cameras** — `PinnedWebcamsPanel`, `api/webcam`, `list-webcams`, the webcam
  seeder, and all three map renderers' webcam layers, full-stack.
- **The Phase-2 loopback control panel** — `settings.html`'s Backend section,
  `GET/POST/DELETE /api/local-config` on the sidecar, the in-panel "Sign in with
  GitHub", and the first-run redirect. Superseded by the config broker above.
- **The Desktop launcher** (`WorldMonitor.app`/`WorldMonitor.url` and the
  `.icns`/`.ico` build assets behind them) — operator decision: one platform-
  specific surface fewer to build, ship, and rehearse an install against. The
  CLI plus a browser bookmark of `http://127.0.0.1:46123/` cover the same
  ground.

### Security — local installs no longer take shared write credentials

- **The installer no longer prompts for `UPSTASH_REDIS_REST_TOKEN` (the full
  read/write token) or `OPENROUTER_API_KEY`.** A local instance was only ever
  asked for the full token so `/api/health`'s snapshot cache would work — but
  that handler *writes* `health:*` keys and a lock to shared Redis, so every
  operator's laptop could wipe the shared cache. It now asks only for the
  **read-only** Upstash token. OpenRouter is a per-operator key set in the AI
  settings tab.
- **The ~26 data-source keys never reach an operator machine** — they live only
  in the org's Supabase `pipeline_config`, read only by the cloud worker.
- **`api/health.js` runs credential-free under `LOCAL_API_MODE=tauri-sidecar`.**
  It skips the cross-instance snapshot cache + refresh lock and sweeps the
  registry directly; `redisPipeline`'s sidecar branch serves that sweep's mixed
  `GET`/`STRLEN`/`LLEN`/`EXISTS` batch from the SQLite mirror (previously
  GET-only, so the whole batch failed closed → 503 `REDIS_DOWN`). The endpoint
  returns a real verdict from local data with zero Redis credentials and never
  writes to shared Redis. Edge/production behaviour is unchanged.

## [2.12.0] - 2026-09-03

Windows support for the downloadable bundle.

- `worldmonitor-local` now manages the backend on **Windows** via a per-user
  Scheduled Task (`WorldMonitorLocal`) that starts at logon — no admin rights.
  `install` writes a Task Scheduler XML plus a hidden-window `.cmd`/`.vbs`
  launcher under `~/.worldmonitor/`; `restart` kills the port listener and
  re-runs the task; `uninstall` removes all three. `status` reports the task
  state. macOS/launchd behaviour is unchanged.
- New `install.ps1` (PowerShell) mirrors `install.sh`: Node ≥ 22.5 check,
  `npm ci --omit=dev --ignore-scripts`, interactive `.env`, task registration,
  and a `code --install-extension` of the bundled `.vsix`.
- `build-release-bundle.mjs` now also emits `worldmonitor-local-<v>.zip`
  (Windows) beside the `.tar.gz`, each with its own `.sha256`.
- The VS Code extension's `startBackend()` uses `schtasks /run` on Windows
  instead of `launchctl`; "run the installer" wording replaces "in the repo".

## [2.11.0] - 2026-09-03

First tagged release. Ships the standalone local backend
(`worldmonitor-local`) and the VS Code Local Dashboard extension as a
downloadable macOS bundle — see `INSTALL.md`. Everything below accumulated
since `2.6.1`; the intervening `2.6.2`–`2.10.0` version bumps were never
changelogged and are folded in here.

### Changed

- **CII formula `v8`** — fixed dead UCDP conflict-floor attribution. The server
  scorer read non-existent `intensity_level` / `type_of_violence` fields from the
  cached `conflict:ucdp-events:v1` feed (whose rows actually carry `violenceType`,
  `deathsBest`, and `dateStart`), so UCDP never applied its war (floor 70) / minor
  (floor 50) score floor and never counted toward `/api/health.riskScores`
  realtime signal coverage. UCDP is now classified per country over a 2-year
  trailing window (war when total deaths > 1000 or event count > 100; minor when
  event count > 10), matching the frontend `deriveUcdpClassifications` heuristic.
  The health coverage metric's conflict family is now satisfied by EITHER the
  ACLED API path OR UCDP, so a thin/empty ACLED window no longer flips health to
  `COVERAGE_PARTIAL` while UCDP is healthy. `combinedScore` values rise for active
  UCDP conflict countries (e.g. UA/PK/MX gain a war floor); the risk-score cache
  key family moved to `risk:scores:sebuf:v8` and emitted `methodology_version` is
  now `v8`, so clients should re-baseline.
- **CII formula `v7`** — score attribution now changes for the second
  gap-closure batch. Coordinate attribution resolves three-way bbox overlaps
  before pairwise border rules, so Punggye-ri maps to KP instead of CN and
  Lublin maps to PL instead of UA; the seed mirror uses the same resolver.
  Targeted probes also cover Lhasa, Gaziantep, Kermanshah, Quetta/Islamabad,
  Dammam, Tabuk, Ruili, Belogorsk, north Hokkaido, and Amman. Climate anomaly
  boosts now cover the producer-emitted `Europe`, `East Asia`, and
  `Latin America` zones, restoring KP/KR/JP/PL/DE/FR/GB/VE coverage, and future
  unknown zones can fall back through anomaly coordinates when available.
  `combinedScore` values may shift for affected records, the risk-score cache
  key family moved to `risk:scores:sebuf:v7`, and emitted
  `methodology_version` is now `v7`; clients should re-baseline. Remaining
  coordinate attribution is still a rectangular approximation, not full
  point-in-polygon border geometry.
- **CII formula `v6`** — score attribution now changes as one batch for country
  text, coordinate, and climate anomaly inputs. The seed and server country
  resolvers now agree on token/phrase matching, Rio Grande US/MX border
  segments, the western Korean DMZ, RU/UA, IN/PK, CN/RU, and RU/JP bbox
  overlaps; `north korean` maps to KP and `taiwanese` maps to TW while bare
  `korean` remains ambiguous. Climate anomalies now feed the emitted producer
  zones (`Ukraine`, `California`, `Amazon`, `Taiwan Strait`, `Caribbean`, etc.)
  into CII and translate enum severities into the numeric climate boost scale.
  `combinedScore` values may shift for affected records, the risk-score cache
  key family moved to `risk:scores:sebuf:v6`, and emitted
  `methodology_version` is now `v6`; clients should re-baseline.
- **CII formula `v5`** — `dynamicScore` is now a signed movement delta in the
  range `-100..100`, derived from a valid CII snapshot from approximately 24
  hours earlier. Positive values mean rising risk, negative values mean falling
  risk, and `0` means stable or no valid prior snapshot. The browser fallback
  trend deadband now matches the server rule (`> 1` / `< -1`, an effective
  two-point threshold for whole-point scores). `combinedScore` coefficients are
  unchanged, the risk-score cache key family moved to `risk:scores:sebuf:v5`,
  and emitted `methodology_version` is now `v5`; clients that previously treated
  `dynamicScore` as a non-negative live score should re-baseline.
- **CII methodology `v4`** — country attribution and source inputs were tightened
  for the Composite Instability Index. Text attribution now uses token
  exact-match / phrase matching, known bounding-box overlaps route through
  explicit heuristics, the earthquake seed uses the USGS 4.5-week
  (`4.5_week`) feed, and sanctions scoring reads the full country-count map.
  Client impact: `combinedScore` values may shift for affected countries, the
  risk-score cache key family moved to `risk:scores:sebuf:v4`, and emitted
  `methodology_version` is now `v4`.
- **CII formula `v3`** — conflict event activity now uses log-scaled calibration before the final component cap, preserving distance between moderate and extreme event volumes. The browser CII path now matches the server displacement log-ramp instead of the old `+4/+8` tiers, and browser news-alert pressure is no longer amplified by per-country `eventMultiplier`. Public `combinedScore` values may shift and `methodology_version` is bumped `v2` → `v3`; clients pinned on it should re-baseline. See `docs/methodology/cii-risk-scores.mdx` (#2457, methodology portions of #3726).
- **CII weights source of truth (#3789, foundation for #2457)** — `baselineRisk` and `eventMultiplier` now come from one shared coefficient table used by both server-side risk scoring and frontend client-side CII rendering. The previous 7-country frontend/server drift was resolved to the published server/API values for AF, EG, IQ, JP, KR, LB and QA. Server/API values were unchanged by this refactor — the v3 `methodology_version` bump above is from the calibration changes, not this source-of-truth move.
- **CII formula `v2`** — the Composite Instability Index `Security` component now scores military flights, military vessels and aviation disruptions in addition to GPS jamming (previously GPS-jamming-only — issue #3738). The composite blend gains `newsUrgencyBoost`, `earthquakeBoost`, `sanctionsBoost` and an AIS-disruption boost; `cyberBoost`/`fireBoost` are now severity-weighted. Public `combinedScore` values shift accordingly and `methodology_version` is bumped `v1` → `v2` — clients pinned on it should re-baseline. See `docs/methodology/cii-risk-scores.mdx` (#3864).

### Added

- **Global inflation (all countries)** — the Consumer Prices panel gains a **World** tab surfacing IMF WEO official annual CPI inflation for every reporting economy (~195 countries), sorted highest-first, leading with year-over-year period-average inflation and an end-of-period secondary column, plus a country filter and severity colour bands. Reuses the already-hydrated `imfMacro` bootstrap bundle (no new network). Discoverable via CMD+K — typing "inflation", "global inflation", or "inflation by country" lands directly on the tab through the new `panel:consumer-prices@world` deep-link command.
- **Unified OpenAPI bundle** — `docs/api/worldmonitor.openapi.yaml` is now emitted alongside per-service specs, merging every WorldMonitor RPC into a single OpenAPI 3.1 document (190 operations). Powered by sebuf v0.11.1's origin-level bundle support ([SebastienMelki/sebuf#158](https://github.com/SebastienMelki/sebuf/issues/158)). Bumps `SEBUF_VERSION` in the Makefile from v0.7.0 to v0.11.1 — rerun `make install-plugins` after pulling.
- **Route Explorer**: standalone full-screen modal (CMD+K) for planning shipments between any two countries. Includes Current/Alternatives/Land/Impact tabs, keyboard-first navigation, URL state sharing, strategic-product trade data, dependency flags, and free-tier blur with public route highlight (#2980, #2982, #2994, #2996, #2997, #2998)
- US Treasury customs revenue in Trade Policy panel with monthly data, FYTD year-over-year comparison, and revenue spike highlighting (#1663)
- Security advisories gold standard migration: Railway cron seed fetches 24 government RSS feeds hourly, Vercel reads Redis only (#1637)
- CMD+K full panel coverage: all 55 panels now searchable (was 31), including AI forecasts, correlation panels, webcams, displacement, security advisories (#1656)
- Chokepoint transit intelligence with 3 free data sources: IMF PortWatch (vessel transit counts), CorridorRisk (risk intelligence), AISStream (24h crossing counter) (#1560)
- 13 monitored chokepoints (was 6): added Cape of Good Hope, Gibraltar, Bosporus Strait (absorbs Dardanelles), Korea, Dover, Kerch, Lombok (#1560, #1572)
- Expandable chokepoint cards with TradingView lightweight-charts 180-day time-series (tanker vs cargo) (#1560)
- Real-time transit counting with enter+dwell+exit crossing detection, 30min cooldown (#1560)
- PortWatch, CorridorRisk, and transit seed loops on Railway relay (#1560)
- R2 trace storage for forecast debugging with Cloudflare API upload (#1655)

### Changed

- **Sebuf API migration (#3207)** — scenario + supply-chain endpoints migrated to the typed sebuf contract. RPC URLs now derive from method names; the five renamed v1 URLs remain live as thin aliases so existing integrations keep working:
  - `/api/scenario/v1/run` → `/api/scenario/v1/run-scenario`
  - `/api/scenario/v1/status` → `/api/scenario/v1/get-scenario-status`
  - `/api/scenario/v1/templates` → `/api/scenario/v1/list-scenario-templates`
  - `/api/supply-chain/v1/country-products` → `/api/supply-chain/v1/get-country-products`
  - `/api/supply-chain/v1/multi-sector-cost-shock` → `/api/supply-chain/v1/get-multi-sector-cost-shock`

  Aliases will retire at the next v1→v2 break ([#3282](https://github.com/koala73/worldmonitor/issues/3282)).

- `POST /api/scenario/v1/run-scenario` now returns `200 OK` instead of the pre-migration `202 Accepted` on successful enqueue. sebuf's HTTP annotations don't support per-RPC status codes. Branch on response body `status === "pending"` instead of `response.status === 202`. `statusUrl` is preserved.

### Security

- CDN-Cache-Control header now only set for trusted origins (worldmonitor.app, Vercel previews, Tauri); no-origin server-side requests always reach the edge function so `validateApiKey` can run, closing a potential cache-bypass path for external scrapers
- **Shipping v2 webhook tenant isolation (#3242)** — `POST /api/v2/shipping/webhooks` (register) and `GET /api/v2/shipping/webhooks` (list) now enforce `validateApiKey(req, { forceKey: true })`, matching the sibling `[subscriberId]{,/[action]}` routes and the documented contract in `docs/api-shipping-v2.mdx`. Without this gate, a Clerk-authenticated pro user with no API key would fall through `callerFingerprint()` to the shared `'anon'` bucket and see/overwrite webhooks owned by other `'anon'`-bucket tenants.

### Fixed

- Trade Policy panel WTO gate changed from panel-wide to per-tab, so Revenue tab works on desktop without WTO API key (#1663)
- Conflict-intel seed succeeds without ACLED credentials by accepting empty events when humanitarian/PizzINT data is available (#1651)
- Seed-forecasts crash from top-level @aws-sdk/client-s3 import resolved with lazy dynamic import (#1654)
- Bootstrap desktop timeouts restored (5s/8s) while keeping aggressive web timeouts (1.2s/1.8s) (#1653)
- Service worker navigation reverted to NetworkOnly to prevent stale HTML caching on deploy (#1653)
- Railway seed watch paths fixed for 5 services (seed-insights, seed-unrest-events, seed-prediction-markets, seed-infra, seed-gpsjam)
- PortWatch ArcGIS URL, field names, and chokepoint name mappings (#1572)

## [2.6.1] - 2026-03-11

### Highlights

- **Blog Platform** — Astro-powered blog at /blog with 16 SEO-optimized posts, OG images, and site footer (#1401, #1405, #1409)
- **Country Intelligence** — country facts section with right-click context menu (#1400)
- **Satellite Imagery Overhaul** — globe-native rendering, outline-only polygons, CSP fixes (#1381, #1385, #1376)

### Added

- Astro blog at /blog with 16 SEO posts and build integration (#1401, #1403)
- Blog redesign to match /pro page design system (#1405)
- Blog SEO, OG images, favicon fix, and site footer (#1409)
- Country facts section and right-click context menu for intel panel (#1400)
- Satellite imagery panel enabled in orbital surveillance layer (#1375)
- Globe-native satellite imagery, removed sidebar panel (#1381)
- Layer search filter with synonym support (#1369)
- Close buttons on panels and Add Panel block (#1354)
- Enterprise contact form endpoint (#1365)
- Commodity and happy variants shown on all header versions (#1407)

### Fixed

- NOTAM closures merged into Aviation layer (#1408)
- Intel deep dive layout reordered, duplicate headlines removed (#1404)
- Satellite imagery outline-only polygons to eliminate alpha stacking blue tint (#1385)
- Enterprise form hardened with mandatory fields and lead qualification (#1382)
- Country intel silently dismisses when geocode cannot identify a country (#1383)
- Globe hit targets enlarged for small marker types (#1378)
- Imagery panel hidden for existing users and viewport refetch deadlock (#1377)
- CSP violations for satellite preview images (#1376)
- Safari TypeError filtering and Sentry noise patterns (#1380)
- Swedish locale 'avbruten' TypeError variant filtered (#1402)
- Satellite imagery STAC backend fix, merged into Orbital Surveillance (#1364)
- Aviation "Computed" source replaced with specific labels, reduced cache TTLs (#1374)
- Close button and hover-pause on all marker tooltips (#1371)
- Invalid 'satelliteImagery' removed from LAYER_SYNONYMS (#1370)
- Risk scores seeding gap and seed-meta key mismatch (#1366)
- Consistent LIVE header pattern across news and webcams panels (#1367)
- Globe null guards in path accessor callbacks (#1372)
- Node_modules guard in pre-push hook, pinned Node 22 (#1368)
- Typecheck CI workflow: removed paths-ignore, added push trigger (#1373)
- Theme toggle removed from header (#1407)

## [2.6.0] - 2026-03-09

### Highlights

- **Orbital Surveillance** — real-time satellite tracking layer with TLE propagation (#1278)
- **Premium Finance Suite** — stock analysis tools for Pro tier (#1268)
- **Self-hosted Basemap** — migrated from CARTO to PMTiles on Cloudflare R2 (#1064)
- **GPS Jamming v2** — migrated from gpsjam.org to Wingbits API with H3 hexagons (#1240)
- **Military Flights Overhaul** — centralized via Redis seed + edge handler with OpenSky/Wingbits fallbacks (#1263, #1274, #1275, #1276)
- **Pro Waitlist & Landing Page** — referral system, Turnstile CAPTCHA, 21-language localization (#1140, #1187)
- **Server-side AI Classification** — batch headline classification moves from client to server (#1195)
- **Commodity Variant** — new app variant focused on commodities with relevant panels & layers (#1040, #1100)
- **Health Check System** — comprehensive health endpoint with auto seed-meta freshness tracking (#1091, #1127, #1128)

### Added

- Orbital surveillance layer with real-time satellite tracking via satellite.js (#1278, #1281)
- Premium finance stock analysis suite for Pro tier (#1268)
- GPS jamming migration to Wingbits API with H3 hex grid (#1240)
- Commodity app variant with dedicated panels and map layers (#1040, #1100)
- Pro waitlist landing page with referral system and Turnstile CAPTCHA (#1140)
- Pro landing page localization — 21 languages (#1187)
- Pro page repositioning toward markets, macro & geopolitics (#1261)
- Referral invite banner when visiting via `?ref=` link (#1232)
- Server-side batch AI classification for news headlines (#1195)
- Self-hosted PMTiles basemap on Cloudflare R2, replacing CARTO (#1064)
- Per-provider map theme selector (#1101)
- Globe visual preset setting (Earth / Cosmos) with texture selection (#1090, #1076)
- Comprehensive health check endpoint for UptimeRobot (#1091)
- Auto seed-meta freshness tracking for all RPC handlers (#1127)
- Submarine cables expanded to 86 via TeleGeography API (#1224)
- Pak-Afghan conflict zone and country boundary override system (#1150)
- Sudan and Myanmar conflict zone polygon improvements (#1216)
- Iran events: 28 new location coords, 48h TTL (#1251)
- Tech HQs in Ireland data (#1244)
- BIS data seed job (#1131)
- CoinPaprika fallback for crypto/stablecoin data (#1092)
- Rudaw TV live stream and RSS feed (#1117)
- Dubai and Riyadh added to default airport watchlist (#1144)
- Cmd+K: 16 missing layer toggles (#1289), "See all commands" link with category list (#1270)
- UTM attribution tags on all outbound links (#1233)
- Performance warning dialog replaces hard layer limit (#1088)
- Unified error/retry UX with muted styling and countdown (#1115)
- Settings reorganized into collapsible groups (#1110)
- Reset Layout button with tooltip (#1267, #1250)
- Markdown lint in pre-push hook (#1166)

### Changed

- Military flights centralized via Redis seed + edge handler pattern (#1263)
- Military flights seed with OpenSky anonymous fallback + Wingbits fallback (#1274, #1275)
- Theater posture computed directly in relay instead of pinging Vercel RPC (#1259)
- Countries GeoJSON served from R2 CDN (#1164)
- Consolidated duplicated market data lists into shared JSON configs (#1212)
- Eliminate all frontend external API calls — enforce gold standard pattern (#1217)
- WB indicators seeded on Railway, never called from frontend (#1159, #1157)
- Temporal baseline for news + fires moved to server-side (#1194)
- Panel creation guarded by variant config (#1221)
- Panel tab styles unified to underline pattern across all panels (#1106, #1182, #1190, #1192)
- Reduce default map layers (#1141)
- Share dialog dismissals persist across subdomains via cookies (#1286)
- Country-wide conflict zones use actual country geometry (#1245)
- Aviation seed interval reduced to 1h (#1258)
- Replace curl with native Node.js HTTP CONNECT tunnel in seeds (#1287)
- Seed scripts use `_seed-utils.mjs` shared configs from `scripts/shared/` (#1231, #1234)

### Fixed

- **Rate Limiting**: prioritize `cf-connecting-ip` over `x-real-ip` for correct per-user rate limiting behind CF proxy (#1241)
- **Security**: harden cache keys against injection and hash collision (#1103), per-endpoint rate limits for summarize endpoints (#1161)
- **Map**: prevent ghost layers rendering without a toggle (#1264), DeckGL layer toggles getting stuck (#1248), auto-fallback to OpenFreeMap on basemap failure (#1109), CORS fallback for Carto basemap (#1142), use CORS-enabled R2 URL for PMTiles in Tauri (#1119), CII Instability layer disabled in 3D mode (#1292)
- **Layout**: reconcile ultrawide zones when map is hidden (#1246), keep settings button visible on scaled desktop widths (#1249), exit fullscreen before switching variants (#1253), apply map-hidden layout class on initial load (#1087), preserve panel column position across refresh (#1170, #1108, #1112)
- **Panels**: event delegation to survive setContent debounce (#1203), guard RPC response array access with optional chaining (#1174), clear stuck error headers and sanitize error messages (#1175), lazy panel race conditions + server feed gaps (#1113), Tech Readiness panel loading on full variant (#1208), Strategic Risk panel button listeners (#1214), World Clock green home row (#1202), Airline Intelligence CSS grid layouts (#1197)
- **Pro/Turnstile**: explicit rendering to fix widget race condition (#1189), invisible widget support (#1215), CSP allow Turnstile (#1155), handle `already_registered` state (#1183), reset on enterprise form error (#1222), registration feedback and referral code gen (#1229, #1228), no-cache header for /pro (#1179), correct API endpoint path (#1177), www redirect loop fix (#1198, #1201)
- **SEO**: comprehensive improvements for /pro and main pages (#1271)
- **Railway**: remove custom railpack.json install step causing ENOENT builds (#1296, #1290, #1288)
- **Aviation**: correct cancellation rate calculation and add 12 airports (#1209), unify NOTAM status logic (#1225)
- **Sentry**: triage 26 issues, fix 3 bugs, add 29 noise filters (#1173, #1098)
- **Health**: treat missing seed-meta as stale (#1128), resolve BIS credit and theater posture warnings (#1124), add WB seed loop (#1239), UCDP auth handling (#1252)
- **Country Brief**: formatting, duplication, and news cap fixes (#1219), prevent modal stuck on geocode failure (#1134)
- **Economic**: guard BIS and spending data against undefined (#1162, #1169)
- **Webcams**: detect blocked YouTube embeds on web (#1107), use iframe load event fallback (#1123), MTV Lebanon as live stream (#1122)
- **Desktop**: recover stranded routing fixes and unified error UX (#1160), DRY debounce, error handling, retry cap (#1084), debounce cache writes, batch secret push, lazy panels (#1077)
- **PWA**: bump SW nuke key to v2 for CF-cached 404s (#1081), one-time SW nuke on first visit (#1079)
- **Performance**: only show layer warning when adding layers, not removing (#1265), reduce unnecessary Vercel edge invocations (#1176)
- **i18n**: sync all 20 locales to en.json — zero drift (#1104), correct indentation for geocode error keys (#1147)
- **Insights**: graceful exit, LKG fallback, swap to Gemini 2.5 Flash (#1153, #1154)
- **Seeds**: prevent API quota burn and respect rate limits (#1167), gracefully skip write when validation fails (#1089), seed-meta tracking for all bootstrap keys (#1163, #1138)

## [2.5.25] - 2026-03-04

### Changed

- **Supply Chain v2** — bump chokepoints & minerals cache keys to v2; add `aisDisruptions` field to `ChokepointInfo` (proto, OpenAPI, generated types, handler, UI panel); rename Malacca Strait → Strait of Malacca; reduce chokepoint Redis TTL from 15 min to 5 min; expand description to always show warning + AIS disruption counts; remove Nickel & Copper from critical minerals data (focus on export-controlled minerals); slice top producers to 3; use full FRED series names for shipping indices; add `daily` cache tier (86400s) and move minerals route to it; align client-side circuit breaker TTLs with server TTLs; fix upstream-unavailable banner to only show when no data is present; register supply-chain routes in Vite dev server plugin
- **Cache migration**: old `supply_chain:chokepoints:v1` and `supply_chain:minerals:v1` Redis keys are no longer read by any consumer — they will expire via TTL with no action required

## [2.5.24] - 2026-03-03

### Highlights

- **UCDP conflict data** — integrated Uppsala Conflict Data Program for historical & ongoing armed conflict tracking (#760)
- **Country brief sharing** — maximize mode, shareable URLs, native browser share button, expanded sections (#743, #854)
- **Unified Vercel deployment** — consolidated 4 separate deployments into 1 via runtime variant detection (#756)
- **CDN performance overhaul** — POST→GET conversion, per-domain edge functions, tiered bootstrap for ~46% egress reduction (#753, #795, #838)
- **Security hardening** — CSP script hashes replace unsafe-inline, crypto.randomUUID() for IDs, XSS-safe i18n, Finnhub token header (#781, #844, #861, #744)
- **i18n expansion** — French support with Live TV channels, hardcoded English strings replaced with translation keys (#794, #851, #839)

### Added

- UCDP (Uppsala Conflict Data Program) integration for armed conflict tracking (#760)
- Iran & Strait of Hormuz conflict zones, upgraded Ukraine polygon (#731)
- 100 Iran war events seeded with expanded geocoder (#792)
- Country brief maximize mode, shareable URLs, expanded sections & i18n (#743)
- Native browser share button for country briefs (#854)
- French i18n support with French Live TV channels (#851)
- Geo-restricted live channel support, restored WELT (#765)
- Manage Channels UX — toggle from grid + show all channels (#745)
- Command palette: disambiguate Map vs Panel commands, split country into map/brief (#736)
- Command palette: rotating contextual tips replace static empty state (#737)
- Download App button for web users with dropdown (#734, #735)
- Reset layout button to restore default panel sizes and order (#801)
- System status moved into settings (#735)
- Vercel cron to pre-warm AviationStack cache (#776)
- Runtime variant detection — consolidate 4 Vercel deployments into 1 (#756)
- CJS syntax check in pre-push hook (#769)

### Fixed

- **Security**: XSS — wrap `t()` calls in `escapeHtml()` (#861), use `crypto.randomUUID()` instead of `Math.random()` for ID generation (#844), move Finnhub API key from query string to `X-Finnhub-Token` header (#744)
- **i18n**: replace hardcoded English strings with translation keys (#839), i18n improvements (#794)
- **Market**: parse comma-separated query params and align Railway cache keys (#856), Railway market data cron + complete missing tech feed categories (#850), Yahoo relay fallback + RSS digest relay for blocked feeds (#835), tech UNAVAILABLE feeds + Yahoo batch early-exit + sector heatmap gate (#810)
- **Aviation**: move AviationStack fetching to Railway relay, reduce to 40 airports (#858)
- **UI**: cancel pending debounced calls on component destroy (#848), guard async operations against stale DOM references (#843)
- **Sentry**: guard stale DOM refs, audio.play() compat, add 16 noise filters (#855)
- **Relay**: exponential backoff for failing RSS feeds (#853), deduplicate UCDP constants crashing Railway container (#766)
- **API**: remove `[domain]` catch-all that intercepted all RPC routes (#753 regression) (#785), pageSize bounds validation on research handlers (#819), return 405 for wrong HTTP method (#757), pagination cursor for cyber threats (#754)
- **Conflict**: bump Iran events cache-bust to v7 (#724)
- **OREF**: prevent LLM translation cache from poisoning Hebrew→English pipeline (#733), strip translation labels from World Brief input (#768)
- **Military**: harden USNI fleet report ship name regex (#805)
- **Sidecar**: add required params to ACLED API key validation probe (#804)
- **Macro**: replace hardcoded BTC mining thresholds with Mayer Multiple (#750)
- **Cyber**: reduce GeoIP per-IP timeout from 3s to 1.5s (#748)
- **CSP**: restore unsafe-inline for Vercel bot-challenge pages (#788), add missing script hash and finance variant (#798)
- **Runtime**: route all /api/* calls through CDN edge instead of direct Vercel (#780)
- **Desktop**: detect Linux node target from host arch (#742), harden Windows installer update path + map resize (#739), close update toast after clicking download (#738), only open valid http(s) links externally (#723)
- **Webcams**: replace dead Tel Aviv live stream (#732), replace stale Jerusalem feed (#849)
- Story header uses full domain WORLDMONITOR.APP (#799)
- Open variant nav links in same window instead of new tab (#721)
- Suppress map renders during resize drag (#728)
- Append deduction panel to DOM after async import resolves (#764)
- Deduplicate stale-while-revalidate background fetches in CircuitBreaker (#793)
- CORS fallback, rate-limit bump, RSS proxy allowlist (#814)
- Unavailable stream error messages updated (#759)

### Performance

- Tier slow/fast bootstrap data for ~46% CDN egress reduction (#838)
- Convert POST RPCs to GET for CDN caching (#795)
- Split monolithic edge function into per-domain functions (#753)
- Increase CDN cache TTLs + add stale-if-error across edge functions (#777)
- Bump CDN cache TTLs for oref-alerts and youtube/live (#791)
- Skip wasted direct fetch for Vercel-blocked domains in RSS proxy (#815)

### Security

- Replace CSP unsafe-inline with script hashes and add trust signals (#781)
- Expand Permissions-Policy and tighten CSP connect-src (#779)

### Changed

- Extend support for larger screens (#740)
- Green download button + retire sliding popup (#747)
- Extract shared relay helper into `_relay.js` (#782)
- Consolidate `SummarizeArticleResponse` status fields (#813)
- Consolidate `declare const process` into shared `env.d.ts` (#752)
- Deduplicate `clampInt` into `server/_shared/constants`
- Add error logging for network errors in error mapper (#746)
- Redis error logging + reduced timeouts for edge functions (#749)

---

## [2.5.21] - 2026-03-01

### Highlights

- **Iran Attacks map layer** — conflict events with severity badges, related event popups, and CII integration (#511, #527, #547, #549)
- **Telegram Intel panel** — 27 curated OSINT channels via MTProto relay (#550)
- **OREF Israel Sirens** — real-time alerts with Hebrew→English translation and 24h history bootstrap (#545, #556, #582)
- **GPS/GNSS jamming layer** — detection overlay with CII integration (#570)
- **Day/night terminator** — solar terminator overlay on map (#529)
- **Breaking news alert banner** — audio alerts for critical/high RSS items with cooldown bypass (#508, #516, #533)
- **AviationStack integration** — global airport delays for 128 airports with NOTAM closure detection (#552, #581, #583)
- **Strategic risk score** — theater posture + breaking news wired into scoring algorithm (#584)

### Added

- Iran Attacks map layer with conflict event popups, severity badges, and priority rendering (#511, #527, #549)
- Telegram Intel panel with curated OSINT channel list (#550, #600)
- OREF Israel Sirens panel with Hebrew-to-English translation (#545, #556)
- OREF 24h history bootstrap on relay startup (#582)
- GPS/GNSS jamming detection map layer + CII integration (#570)
- Day/night solar terminator overlay (#529)
- Breaking news active alert banner with audio for critical/high items (#508)
- AviationStack integration for non-US airports + NOTAM closure detection (#552, #581, #583)
- RT (Russia Today) HLS livestream + RSS feeds (#585, #586)
- Iran webcams tab with 4 feeds (#569, #572, #601)
- CBC News optional live channel (#502)
- Strategic risk score wired to theater posture + breaking news (#584)
- CII scoring: security advisories, Iran strikes, OREF sirens, GPS jamming (#547, #559, #570, #579)
- Country brief + CII signal coverage expansion (#611)
- Server-side military bases with 125K+ entries + rate limiting (#496)
- AVIATIONSTACK_API key in desktop settings (#553)
- Iran events seed script and latest data (#575)

### Fixed

- **Aviation**: stale IndexedDB cache invalidation + reduced CDN TTL (#607), broken lock replaced with direct cache + cancellation tiers (#591), query all airports instead of rotating batch (#557), NOTAM routing through Railway relay (#599), always show all monitored airports (#603)
- **Telegram**: AUTH_KEY_DUPLICATED fixes — latch to stop retry spam (#543), 60s startup delay (#587), graceful shutdown + poll guard (#562), ESM import path fixes (#537, #542), missing relay auth headers (#590)
- **Relay**: Polymarket OOM prevention — circuit breaker + concurrency limiter (#519), request deduplication (#513), queue backpressure + response slicing (#593), cache stampede fix (#592), kill switch (#523); smart quotes crash (#563); graceful shutdown (#562, #565); curl for OREF (#546, #567, #571); maxBuffer ENOBUFS (#609); rsshub.app blocked (#526); ERR_HTTP_HEADERS_SENT guard (#509); Telegram memory cleanup (#531)
- **Live news**: 7 stale YouTube fallback IDs replaced (#535, #538), broken Europe channel handles (#541), eNCA handle + VTC NOW removal + CTI News (#604), RT HLS recovery (#610), YouTube proxy auth alignment (#554, #555), residential proxy + gzip for detection (#551)
- **Breaking news**: critical alerts bypass cooldown (#516), keyword gaps filled (#517, #521), fake pubDate filter (#517), SESSION_START gate removed (#533)
- **Threat classifier**: military/conflict keyword gaps + news-to-conflict bridge (#514), Groq 429 stagger (#520)
- **Geo**: tokenization-based matching to prevent false positives (#503), 60+ missing locations in hub index (#528)
- **Iran**: CDN cache-bust pipeline v4 (#524, #532, #544), read-only handler (#518), Gulf misattribution via bbox disambiguation (#532)
- **CII**: Gulf country strike misattribution (#564), compound escalation for military action (#548)
- **Bootstrap**: 401/429 rate limiting fix (#512), hydration cache + polling hardening (#504)
- **Sentry**: guard YT player methods + GM/InvalidState noise (#602), Android OEM WebView bridge injection (#510), setView invalid preset (#580), beforeSend null-filename leak (#561)
- Rate limiting raised to 300 req/min sliding window (#515)
- Vercel preview origin regex generalized + bases cache key (#506)
- Cross-env for Windows-compatible npm scripts (#499)
- Download banner repositioned to bottom-right (#536)
- Stale/expired Polymarket markets filtered (#507)
- Cyber GeoIP centroid fallback jitter made deterministic (#498)
- Cache-control headers hardened for polymarket and rss-proxy (#613)

### Performance

- Server-side military base fetches: debounce + static edge cache tier (#497)
- RSS: refresh interval raised to 10min, cache TTL to 20min (#612)
- Polymarket cache TTL raised to 10 minutes (#568)

### Changed

- Stripped 61 debug console.log calls from 20 service files (#501)
- Bumped version to 2.5.21 (#605)

---

## [2.5.20] - 2026-02-27

### Added

- **Edge caching**: Complete Cloudflare edge cache tier coverage with degraded-response policy (#484)
- **Edge caching**: Cloudflare edge caching for proxy.worldmonitor.app (#478) and api.worldmonitor.app (#471)
- **Edge caching**: Tiered edge Cache-Control aligned to upstream TTLs (#474)
- **API migration**: Convert 52 API endpoints from POST to GET for edge caching (#468)
- **Gateway**: Configurable VITE_WS_API_URL + harden POST-to-GET shim (#480)
- **Cache**: Negative-result caching for cachedFetchJson (#466)
- **Security advisories**: New panel with government travel alerts (#460)
- **Settings**: Redesign settings window with VS Code-style sidebar layout (#461)

### Fixed

- **Commodities panel**: Was showing stocks instead of commodities — circuit breaker SWR returned stale data from a different call when cacheTtlMs=0 (#483)
- **Analytics**: Use greedy regex in PostHog ingest rewrites (#481)
- **Sentry**: Add noise filters for 4 unresolved issues (#479)
- **Gateway**: Convert stale POST requests to GET for backwards compat (#477)
- **Desktop**: Enable click-to-play YouTube embeds + CISA feed fixes (#476)
- **Tech variant**: Use rss() for CISA feed, drop build from pre-push hook (#475)
- **Security advisories**: Route feeds through RSS proxy to avoid CORS blocks (#473)
- **API routing**: Move 5 path-param endpoints to query params for Vercel routing (#472)
- **Beta**: Eagerly load T5-small model when beta mode is enabled
- **Scripts**: Handle escaped apostrophes in feed name regex (#455)
- **Wingbits**: Add 5-minute backoff on /v1/flights failures (#459)
- **Ollama**: Strip thinking tokens, raise max_tokens, fix panel summary cache (#456)
- **RSS/HLS**: RSS feed repairs, HLS native playback, summarization cache fix (#452)

### Performance

- **AIS proxy**: Increase AIS snapshot edge TTL from 2s to 10s (#482)

---

## [2.5.10] - 2026-02-26

### Fixed

- **Yahoo Finance rate-limit UX**: Show "rate limited — retrying shortly" instead of generic "Failed to load" on Markets, ETF, Commodities, and Sector panels when Yahoo returns 429 (#407)
- **Sequential Yahoo calls**: Replace `Promise.all` with staggered batching in commodity quotes, ETF flows, and macro signals to prevent 429 rate limiting (#406)
- **Sector heatmap Yahoo fallback**: Sector data now loads via Yahoo Finance when `FINNHUB_API_KEY` is missing (#406)
- **Finnhub-to-Yahoo fallback**: Market quotes route Finnhub symbols through Yahoo when API key is not configured (#407)
- **ETF early-exit on rate limit**: Skip retry loop and show rate-limit message immediately instead of waiting 60s (#407)
- **Sidecar auth resilience**: 401-retry with token refresh for stale sidecar tokens after restart; `diagFetch` auth helper for settings window diagnostics (#407)
- **Verbose toggle persistence**: Write verbose state to writable data directory instead of read-only app bundle on macOS (#407)
- **AI summary verbosity**: Tighten prompts to 2 sentences / 60 words max with `max_tokens` reduced from 150 to 100 (#404)
- **Settings modal title**: Rename from "PANELS" to "SETTINGS" across all 17 locales (#403)
- **Sentry noise filters**: CSS.escape() for news ID selectors, player.destroy guard, 11 new ignoreErrors patterns, blob: URL extension frame filter (#402)

---

## [2.5.6] - 2026-02-23

### Added

- **Greek (Ελληνικά) locale** — full translation of all 1,397 i18n keys (#256)
- **Nigeria RSS feeds** — 5 new sources: Premium Times, Vanguard, Channels TV, Daily Trust, ThisDay Live
- **Greek locale feeds** — Naftemporiki, in.gr, iefimerida.gr for Greek-language news coverage
- **Brasil Paralelo source** — Brazilian news with RSS feed and source tier (#260)

### Performance

- **AIS relay optimization** — backpressure queue with configurable watermarks, spatial indexing for chokepoint detection (O(chokepoints) vs O(chokepoints × vessels)), pre-serialized + pre-gzipped snapshot cache eliminating per-request JSON.stringify + gzip CPU (#266)

### Fixed

- **Vietnam flag country code** — corrected flag emoji in language selector (#245)
- **Sentry noise filters** — added patterns for SW FetchEvent, PostHog ingest; enabled SW POST method for PostHog analytics (#246)
- **Service Worker same-origin routing** — restricted SW route patterns to same-origin only, preventing cross-origin fetch interception (#247, #251)
- **Social preview bot allowlisting** — whitelisted Twitterbot, facebookexternalhit, and other crawlers on OG image assets (#251)
- **Windows CORS for Tauri** — allow `http://` origin from `tauri.localhost` for Windows desktop builds (#262)
- **Linux AppImage GLib crash** — fix GLib symbol mismatch on newer distros by bundling compatible libraries (#263)

---

## [2.5.2] - 2026-02-21

### Fixed

- **QuotaExceededError handling** — detect storage quota exhaustion and stop further writes to localStorage/IndexedDB instead of silently failing; shared `markStorageQuotaExceeded()` flag across persistent-cache and utility storage
- **deck.gl null.getProjection crash** — wrap `setProps()` calls in try/catch to survive map mid-teardown races in debounced/RAF callbacks
- **MapLibre "Style is not done loading"** — guard `setFilter()` in mousemove/mouseout handlers during theme switches
- **YouTube invalid video ID** — validate video ID format (`/^[\w-]{10,12}$/`) before passing to IFrame Player constructor
- **Vercel build skip on empty SHA** — guard `ignoreCommand` against unset `VERCEL_GIT_PREVIOUS_SHA` (first deploy, force deploy) which caused `git diff` to fail and cancel builds
- **Sentry noise filters** — added 7 patterns: iOS readonly property, SW FetchEvent, toLowerCase/trim/indexOf injections, QuotaExceededError

---

## [2.5.1] - 2026-02-20

### Performance

- **Batch FRED API requests** — frontend now sends a single request with comma-separated series IDs instead of 7 parallel edge function invocations, eliminating Vercel 25s timeouts
- **Parallel UCDP page fetches** — replaced sequential loop with Promise.all for up to 12 pages, cutting fetch time from ~96s worst-case to ~8s
- **Bot protection middleware** — blocks known social-media crawlers from hitting API routes, reducing unnecessary edge function invocations
- **Extended API cache TTLs** — country-intel 12h→24h, GDELT 2h→4h, nuclear 12h→24h; Vercel ignoreCommand skips non-code deploys

### Fixed

- **Partial UCDP cache poisoning** — failed page fetches no longer silently produce incomplete results cached for 6h; partial results get 10-min TTL in both Redis and memory, with `partial: true` flag propagated to CDN cache headers
- **FRED upstream error masking** — single-series failures now return 502 instead of empty 200; batch mode surfaces per-series errors and returns 502 when all fail
- **Sentry `Load failed` filter** — widened regex from `^TypeError: Load failed$` to `^TypeError: Load failed( \(.*\))?$` to catch host-suffixed variants (e.g., gamma-api.polymarket.com)
- **Tooltip XSS hardening** — replaced `rawHtml()` with `safeHtml()` allowlist sanitizer for panel info tooltips
- **UCDP country endpoint** — added missing HTTP method guards (OPTIONS/GET)
- **Middleware exact path matching** — social preview bot allowlist uses `Set.has()` instead of `startsWith()` prefix matching

### Changed

- FRED batch API supports up to 15 comma-separated series IDs with deduplication
- Missing FRED API key returns 200 with `X-Data-Status: skipped-no-api-key` header instead of silent empty response
- LAYER_TO_SOURCE config extracted from duplicate inline mappings into shared constant

---

## [2.5.0] - 2026-02-20

### Highlights

**Local LLM Support (Ollama / LM Studio)** — Run AI summarization entirely on your own hardware with zero cloud dependency. The desktop app auto-discovers models from any OpenAI-compatible local inference server (Ollama, LM Studio, llama.cpp, vLLM) and populates a selection dropdown. A 4-tier fallback chain ensures summaries always generate: Local LLM → Groq → OpenRouter → browser-side T5. Combined with the Tauri desktop app, this enables fully air-gapped intelligence analysis where no data leaves your machine.

### Added

- **Ollama / LM Studio integration** — local AI summarization via OpenAI-compatible `/v1/chat/completions` endpoint with automatic model discovery, embedding model filtering, and fallback to manual text input
- **4-tier summarization fallback chain** — Ollama (local) → Groq (cloud) → OpenRouter (cloud) → Transformers.js T5 (browser), each with 5-second timeout before silently advancing to the next
- **Shared summarization handler factory** — all three API tiers use identical logic for headline deduplication (Jaccard >0.6), variant-aware prompting, language-aware output, and Redis caching (`summary:v3:{mode}:{variant}:{lang}:{hash}`)
- **Settings window with 3 tabs** — dedicated **LLMs** tab (Ollama endpoint/model, Groq, OpenRouter), **API Keys** tab (12+ data source credentials), and **Debug & Logs** tab (traffic log, verbose mode, log file access). Each tab runs an independent verification pipeline
- **Consolidated keychain vault** — all desktop secrets stored as a single JSON blob in one OS keychain entry (`secrets-vault`), reducing macOS Keychain authorization prompts from 20+ to exactly 1 on app startup. One-time auto-migration from individual entries with cleanup
- **Cross-window secret synchronization** — saving credentials in the Settings window immediately syncs to the main dashboard via `localStorage` broadcast, with no app restart needed
- **API key verification pipeline** — each credential is validated against its provider's actual API endpoint. Network errors (timeouts, DNS failures) soft-pass to prevent transient failures from blocking key storage; only explicit 401/403 marks a key invalid
- **Plaintext URL inputs** — endpoint URLs (Ollama API, relay URLs, model names) display as readable text instead of masked password dots in Settings
- **5 new defense/intel RSS feeds** — Military Times, Task & Purpose, USNI News, Oryx OSINT, UK Ministry of Defence
- **Koeberg nuclear power plant** — added to the nuclear facilities map layer (the only commercial reactor in Africa, Cape Town, South Africa)
- **Privacy & Offline Architecture** documentation — README now details the three privacy levels: full cloud, desktop with cloud APIs, and air-gapped local with Ollama
- **AI Summarization Chain** documentation — README includes provider fallback flow diagram and detailed explanation of headline deduplication, variant-aware prompting, and cross-user cache deduplication

### Changed

- AI fallback chain now starts with Ollama (local) before cloud providers
- Feature toggles increased from 14 to 15 (added AI/Ollama)
- Desktop architecture uses consolidated vault instead of per-key keychain entries
- README expanded with ~85 lines of new content covering local LLM support, privacy architecture, summarization chain internals, and desktop readiness framework

### Fixed

- URL and model fields in Settings display as plaintext instead of masked password dots
- OpenAI-compatible endpoint flow hardened for Ollama/LM Studio response format differences (thinking tokens, missing `choices` array edge cases)
- Sentry null guard for `getProjection()` crash with 6 additional noise filters
- PathLayer cache cleared on layer toggle-off to prevent stale WebGL buffer rendering

---

## [2.4.1] - 2026-02-19

### Fixed

- **Map PathLayer cache**: Clear PathLayer on toggle-off to prevent stale WebGL buffers
- **Sentry noise**: Null guard for `getProjection()` crash and 6 additional noise filters
- **Markdown docs**: Resolve lint errors in documentation files

---

## [2.4.0] - 2026-02-19

### Added

- **Live Webcams Panel**: 2x2 grid of live YouTube webcam feeds from global hotspots with region filters (Middle East, Europe, Asia-Pacific, Americas), grid/single view toggle, idle detection, and full i18n support (#111)
- **Linux download**: added `.AppImage` option to download banner

### Changed

- **Mobile detection**: use viewport width only for mobile detection; touch-capable notebooks (e.g. ROG Flow X13) now get desktop layout (#113)
- **Webcam feeds**: curated Tel Aviv, Mecca, LA, Miami; replaced dead Tokyo feed; diverse ALL grid with Jerusalem, Tehran, Kyiv, Washington

### Fixed

- **Le Monde RSS**: English feed URL updated (`/en/rss/full.xml` → `/en/rss/une.xml`) to fix 404
- **Workbox precache**: added `html` to `globPatterns` so `navigateFallback` works for offline PWA
- **Panel ordering**: one-time migration ensures Live Webcams follows Live News for existing users
- **Mobile popups**: improved sheet/touch/controls layout (#109)
- **Intelligence alerts**: disabled on mobile to reduce noise (#110)
- **RSS proxy**: added 8 missing domains to allowlist
- **HTML tags**: repaired malformed tags in panel template literals
- **ML worker**: wrapped `unloadModel()` in try/catch to prevent unhandled timeout rejections
- **YouTube player**: optional chaining on `playVideo?.()` / `pauseVideo?.()` for initialization race
- **Panel drag**: guarded `.closest()` on non-Element event targets
- **Beta mode**: resolved race condition and timeout failures
- **Sentry noise**: added filters for Firefox `too much recursion`, maplibre `_layers`/`id`/`type` null crashes

## [2.3.9] - 2026-02-18

### Added

- **Full internationalization (14 locales)**: English, French, German, Spanish, Italian, Polish, Portuguese, Dutch, Swedish, Russian, Arabic, Chinese Simplified, Japanese — each with 1100+ translated keys
- **RTL support**: Arabic locale with `dir="rtl"`, dedicated RTL CSS overrides, regional language code normalization (e.g. `ar-SA` correctly triggers RTL)
- **Language switcher**: in-app locale picker with flag icons, persists to localStorage
- **i18n infrastructure**: i18next with browser language detection and English fallback
- **Community discussion widget**: floating pill linking to GitHub Discussions with delayed appearance and permanent dismiss
- **Linux AppImage**: added `ubuntu-22.04` to CI build matrix with webkit2gtk/appindicator dependencies
- **NHK World and Nikkei Asia**: added RSS feeds for Japan news coverage
- **Intelligence Findings badge toggle**: option to disable the findings badge in the UI

### Changed

- **Zero hardcoded English**: all UI text routed through `t()` — panels, modals, tooltips, popups, map legends, alert templates, signal descriptions
- **Trending proper-noun detection**: improved mid-sentence capitalization heuristic with all-caps fallback when ML classifier is unavailable
- **Stopword suppression**: added missing English stopwords to trending keyword filter

### Fixed

- **Dead UTC clock**: removed `#timeDisplay` element that permanently displayed `--:--:-- UTC`
- **Community widget duplicates**: added DOM idempotency guard preventing duplicate widgets on repeated news refresh cycles
- **Settings help text**: suppressed raw i18n key paths rendering when translation is missing
- **Intelligence Findings badge**: fixed toggle state and listener lifecycle
- **Context menu styles**: restored intel-findings context menu styles
- **CSS theme variables**: defined missing `--panel-bg` and `--panel-border` variables

## [2.3.8] - 2026-02-17

### Added

- **Finance variant**: Added a dedicated market-first variant (`finance.worldmonitor.app`) with finance/trading-focused feeds, panels, and map defaults
- **Finance desktop profile**: Added finance-specific desktop config and build profile for Tauri packaging

### Changed

- **Variant feed loading**: `loadNews` now enumerates categories dynamically and stages category fetches with bounded concurrency across variants
- **Feed resilience**: Replaced direct MarketWatch RSS usage in finance/full/tech paths with Google News-backed fallback queries
- **Classification pressure controls**: Tightened AI classification budgets for tech/full and tuned per-feed caps to reduce startup burst pressure
- **Timeline behavior**: Wired timeline filtering consistently across map and news panels
- **AI summarization defaults**: Switched OpenRouter summarization to auto-routed free-tier model selection

### Fixed

- **Finance panel parity**: Kept data-rich panels while adding news panels for finance instead of removing core data surfaces
- **Desktop finance map parity**: Finance variant now runs first-class Deck.GL map/layer behavior on desktop runtime
- **Polymarket fallback**: Added one-time direct connectivity probe and memoized fallback to prevent repeated `ERR_CONNECTION_RESET` storms
- **FRED fallback behavior**: Missing `FRED_API_KEY` now returns graceful empty payloads instead of repeated hard 500s
- **Preview CSP tooling**: Allowed `https://vercel.live` script in CSP so Vercel preview feedback injection is not blocked
- **Trending quality**: Suppressed noisy generic finance terms in keyword spike detection
- **Mobile UX**: Hidden desktop download prompt on mobile devices

## [2.3.7] - 2026-02-16

### Added

- **Full light mode theme**: Complete light/dark theme system with CSS custom properties, ThemeManager module, FOUC prevention, and `getCSSColor()` utility for theme-aware inline styles
- **Theme-aware maps and charts**: Deck.GL basemap, overlay layers, and CountryTimeline charts respond to theme changes in real time
- **Dark/light mode header toggle**: Sun/moon icon in the header bar for quick theme switching, replacing the duplicate UTC clock
- **Desktop update checker**: Architecture-aware download links for macOS (ARM/Intel) and Windows
- **Node.js bundled in Tauri installer**: Sidecar no longer requires system Node.js
- **Markdown linting**: Added markdownlint config and CI workflow

### Changed

- **Panels modal**: Reverted from "Settings" back to "Panels" — removed redundant Appearance section now that header has theme toggle
- **Default panels**: Enabled UCDP Conflict Events, UNHCR Displacement, Climate Anomalies, and Population Exposure panels by default

### Fixed

- **CORS for Tauri desktop**: Fixed CORS issues for desktop app requests
- **Markets panel**: Keep Yahoo-backed data visible when Finnhub API key is skipped
- **Windows UNC paths**: Preserve extended-length path prefix when sanitizing sidecar script path
- **Light mode readability**: Darkened neon semantic colors and overlay backgrounds for light mode contrast

## [2.3.6] - 2026-02-16

### Fixed

- **Windows console window**: Hide the `node.exe` console window that appeared alongside the desktop app on Windows

## [2.3.5] - 2026-02-16

### Changed

- **Panel error messages**: Differentiated error messages per panel so users see context-specific guidance instead of generic failures
- **Desktop config auto-hide**: Desktop configuration panel automatically hides on web deployments where it is not relevant

## [2.3.4] - 2026-02-16

### Fixed

- **Windows sidecar crash**: Strip `\\?\` UNC extended-length prefix from paths before passing to Node.js — Tauri `resource_dir()` on Windows returns UNC-prefixed paths that cause `EISDIR: lstat 'C:'` in Node.js module resolution
- **Windows sidecar CWD**: Set explicit `current_dir` on the Node.js Command to prevent bare drive-letter working directory issues from NSIS shortcut launcher
- **Sidecar package scope**: Add `package.json` with `"type": "module"` to sidecar directory, preventing Node.js from walking up the entire directory tree during ESM scope resolution

## [2.3.3] - 2026-02-16

### Fixed

- **Keychain persistence**: Enable `apple-native` (macOS) and `windows-native` (Windows) features for the `keyring` crate — v3 ships with no default platform backends, so API keys were stored in-memory only and lost on restart
- **Settings key verification**: Soft-pass network errors during API key verification so transient sidecar failures don't block saving
- **Resilient keychain reads**: Use `Promise.allSettled` in `loadDesktopSecrets` so a single key failure doesn't discard all loaded secrets
- **Settings window capabilities**: Add `"settings"` to Tauri capabilities window list for core plugin permissions
- **Input preservation**: Capture unsaved input values before DOM re-render in settings panel

## [2.3.0] - 2026-02-15

### Security

- **CORS hardening**: Tighten Vercel preview deployment regex to block origin spoofing (`worldmonitorEVIL.vercel.app`)
- **Sidecar auth bypass**: Move `/api/local-env-update` behind `LOCAL_API_TOKEN` auth check
- **Env key allowlist**: Restrict sidecar env mutations to 18 known secret keys (matching `SUPPORTED_SECRET_KEYS`)
- **postMessage validation**: Add `origin` and `source` checks on incoming messages in LiveNewsPanel
- **postMessage targetOrigin**: Replace wildcard `'*'` with specific embed origin
- **CORS enforcement**: Add `isDisallowedOrigin()` check to 25+ API endpoints that were missing it
- **Custom CORS migration**: Migrate `gdelt-geo` and `eia` from custom CORS to shared `_cors.js` module
- **New CORS coverage**: Add CORS headers + origin check to `firms-fires`, `stock-index`, `youtube/live`
- **YouTube embed origins**: Tighten `ALLOWED_ORIGINS` regex in `youtube/embed.js`
- **CSP hardening**: Remove `'unsafe-inline'` from `script-src` in both `index.html` and `tauri.conf.json`
- **iframe sandbox**: Add `sandbox="allow-scripts allow-same-origin allow-presentation"` to YouTube embed iframe
- **Meta tag validation**: Validate URL query params with regex allowlist in `parseStoryParams()`

### Fixed

- **Service worker stale assets**: Add `skipWaiting`, `clientsClaim`, and `cleanupOutdatedCaches` to workbox config — fixes `NS_ERROR_CORRUPTED_CONTENT` / MIME type errors when users have a cached SW serving old HTML after redeployment

## [2.2.6] - 2026-02-14

### Fixed

- Filter trending noise and fix sidecar auth
- Restore tech variant panels
- Remove Market Radar and Economic Data panels from tech variant

### Docs

- Add developer X/Twitter link to Support section
- Add cyber threat API keys to `.env.example`

## [2.2.5] - 2026-02-13

### Security

- Migrate all Vercel edge functions to CORS allowlist
- Restrict Railway relay CORS to allowed origins only

### Fixed

- Hide desktop config panel on web
- Route World Bank & Polymarket via Railway relay

## [2.2.3] - 2026-02-12

### Added

- Cyber threat intelligence map layer (Feodo Tracker, URLhaus, C2IntelFeeds, OTX, AbuseIPDB)
- Trending keyword spike detection with end-to-end flow
- Download desktop app slide-in banner for web visitors
- Country briefs in Cmd+K search

### Changed

- Redesign 4 panels with table layouts and scoped styles
- Redesign population exposure panel and reorder UCDP columns
- Dramatically increase cyber threat map density

### Fixed

- Resolve z-index conflict between pinned map and panels grid
- Cap geo enrichment at 12s timeout, prevent duplicate download banners
- Replace ipwho.is/ipapi.co with ipinfo.io/freeipapi.com for geo enrichment
- Harden trending spike processing and optimize hot paths
- Improve cyber threat tooltip/popup UX and dot visibility

## [2.2.2] - 2026-02-10

### Added

- Full-page Country Brief Page replacing modal overlay
- Download redirect API for platform-specific installers

### Fixed

- Normalize country name from GeoJSON to canonical TIER1 name
- Tighten headline relevance, add Top News section, compact markets
- Hide desktop config panel on web, fix irrelevant prediction markets
- Tone down climate anomalies heatmap to stop obscuring other layers
- macOS: hide window on close instead of quitting

### Performance

- Reduce idle CPU from pulse animation loop
- Harden regression guardrails in CI, cache, and map clustering

## [2.2.1] - 2026-02-08

### Fixed

- Consolidate variant naming and fix PWA tile caching
- Windows settings window: async command, no menu bar, no white flash
- Constrain layers menu height in DeckGLMap
- Allow Cloudflare Insights script in CSP
- macOS build failures when Apple signing secrets are missing

## [2.2.0] - 2026-02-07

Initial v2.2 release with multi-variant support (World + Tech), desktop app (Tauri), and comprehensive geopolitical intelligence features.
