import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyKey, isMirroredKey, isAisResultsKey, AIS_RESULTS_KEYS } from '../scripts/shared/sync-domains.mjs';

// Workstream 4 (backlog doc-4 (was PLATFORM_ARCHITECTURE.md) P6): the old SYNC_PREFIXES allowlist
// is gone. classifyKey() is default-allow with three states; isMirroredKey()
// is the fast-path push gate == `classifyKey(key) === 'mirror'`.

describe('classifyKey — denylist model', () => {
  it('mirrors an ordinary data key', () => {
    assert.equal(classifyKey('resilience:scores:v1:US'), 'mirror');
    assert.equal(classifyKey('market:quote:v1:AAPL'), 'mirror');
    assert.equal(classifyKey('theater-posture:sebuf:v1'), 'mirror');
  });

  // The whole point of the inversion: a domain nobody has touched this file
  // for still reaches the mirror. Under the old allowlist this returned
  // false until someone remembered to add the prefix by hand.
  it('mirrors a brand-new data prefix with no code change here', () => {
    assert.equal(classifyKey('some-brand-new-domain:widget:v1'), 'mirror');
    assert.equal(isMirroredKey('some-brand-new-domain:widget:v1'), true);
  });

  it('rejects non-string / empty input', () => {
    assert.equal(classifyKey(null), 'deny');
    assert.equal(classifyKey(undefined), 'deny');
    assert.equal(classifyKey(42), 'deny');
    assert.equal(classifyKey(''), 'deny');
  });

  describe('denied prefixes (internal bookkeeping / infra / probes)', () => {
    for (const key of [
      'story:alias:abc123',
      'wm:notif:dedup:x',
      'cache:abuseipdb:1.2.3.4',
      'digest:notifications:last-run',
      'baseline:unrest:US',
      'seed-routes:v1',
      'seed-activated:economic',
      'seed-lock:seed-forecasts',
      'health:last-failure',
      'health:failure-log',
      'health:failure-log-sig',
      'health:verdict:v1',
      'health:verdict:compact:v1',
      'rl:ep:api/news',
      'rl:apikey:day:u1:2026-09-04',
      'rate:global',
      'llm:direct-usage:u1:2026-09-04',
      'relay:ais:window',
      'cf:cache:purge', // cf:cache: only — NOT a blanket cf: deny (see regression block below)
      'shared:config:v1',
      'ci-sebuf:probe',
      'wm-smoke-test:ping',
      'preview:deadbeef:market:quote:v1',
      'sync:changelog',
      'session:abc',
      'idempotency:xyz',
      'ratelimit:foo',
      'lock:seed',
    ]) {
      it(`denies ${key}`, () => {
        assert.equal(classifyKey(key), 'deny');
        assert.equal(isMirroredKey(key), false);
      });
    }
  });

  describe('denied by shape, regardless of domain', () => {
    it('denies a credential key even under a data-looking prefix', () => {
      assert.equal(classifyKey('acled:oauth:token'), 'deny');
      assert.equal(classifyKey('finnhub:api:secret'), 'deny');
      assert.equal(classifyKey('som-provider:oauth:refresh'), 'deny');
    });
    it('denies a pagination/sync cursor key', () => {
      assert.equal(classifyKey('news:ingest:cursor'), 'deny');
    });
    it('denies a smoke-test key under any variant', () => {
      assert.equal(classifyKey('wm:smoke-test:ping'), 'deny');
    });
  });

  // Regression: forecast:simulation-task* is a LIVE worker queue (a ZSET the
  // simulation worker ZRANGEs) sitting under the otherwise-mirrored
  // `forecast:` prefix. No shape pattern catches it — carried verbatim
  // across the allowlist→denylist inversion. (Originally found via
  // tests/simulation-queue-parity.test.mts breaking, not by design.)
  describe('forecast:simulation-task exclusion (regression)', () => {
    it('denies the internal worker task queue key', () => {
      assert.equal(classifyKey('forecast:simulation-task:v1:1734567890123-abc'), 'deny');
      assert.equal(classifyKey('forecast:simulation-task-queue:v1'), 'deny');
    });
    it('still mirrors ordinary forecast: display data', () => {
      assert.equal(classifyKey('forecast:predictions:v1'), 'mirror');
    });
  });

  // brief: is the one user-scoped prefix. The shared brief:llm:* subtree is
  // 'mirror' (safe to push to everyone); every other brief: key is
  // 'mirror-filtered' — the rescan keeps it after keepKey() scopes it to the
  // current operator, and the fast-path push NEVER carries it (sync:notify is
  // one global channel; a brief:<other-uid>:* row pushed there would land in
  // every operator's mirror — the session-39 leak this split prevents).
  describe('brief: three-state split', () => {
    it('marks a per-user brief key mirror-filtered — never pushed on the fast path', () => {
      assert.equal(classifyKey('brief:11111111-2222-3333-4444-555555555555:latest'), 'mirror-filtered');
      assert.equal(classifyKey('brief:latest:11111111-2222-3333-4444-555555555555'), 'mirror-filtered');
      assert.equal(isMirroredKey('brief:11111111-2222-3333-4444-555555555555:latest'), false);
    });
    it('marks the shared brief:llm: subtree plain mirror', () => {
      assert.equal(classifyKey('brief:llm:description:abcdef'), 'mirror');
      assert.equal(isMirroredKey('brief:llm:description:abcdef'), true);
    });
  });

  // Regression: `cf:radar:*` is Cloudflare Radar DISPLAY data (the DDoS +
  // traffic-anomaly infra panels), written by scripts/seed-internet-outages.mjs.
  // Its handlers are pure Redis readers with no fetch fallback. A blanket `cf:`
  // deny (the shape until session 65) left both panels permanently blank on the
  // operator mirror. The deny is now scoped to `cf:cache:` (cache-purge
  // bookkeeping) only.
  describe('cf: deny is scoped to cf:cache: (regression)', () => {
    it('mirrors Cloudflare Radar panel data', () => {
      assert.equal(classifyKey('cf:radar:ddos:v1'), 'mirror');
      assert.equal(classifyKey('cf:radar:traffic-anomalies:v1'), 'mirror');
      assert.equal(isMirroredKey('cf:radar:ddos:v1'), true);
    });
    it('still denies cf:cache: purge bookkeeping', () => {
      assert.equal(classifyKey('cf:cache:purge'), 'deny');
    });
  });

  // Regression: a blanket `health:` / `temporal:` deny swallowed real panel
  // datasets (diseaseOutbreaks, healthAirQuality, vpdTracker*, chinaCoverage,
  // temporalAnomalies) — permanently blank on every local install until
  // 2026-09-26 (wmtest v2.13.16 data-pipeline review, finding A).
  describe('health:/temporal: deny is scoped to bookkeeping (regression)', () => {
    for (const key of [
      'health:disease-outbreaks:v1',
      'health:air-quality:v1',
      'health:vpd-tracker:realtime:v1',
      'health:vpd-tracker:historical:v1',
      'health:china-coverage:v1',
      'temporal:anomalies:v1',
    ]) {
      it(`mirrors panel data ${key}`, () => {
        assert.equal(classifyKey(key), 'mirror');
        assert.equal(isMirroredKey(key), true);
      });
    }
  });

  // Regression (wmtest v2.13.16 review, finding B): seed-meta:* was denied, so
  // the mirror held 0 seed-meta rows and api/health.js readSeedMeta() graded
  // every key with data STALE_SEED — local /api/health permanently UNHEALTHY.
  describe('seed-meta:* is mirrored (regression)', () => {
    it('mirrors seed-meta freshness rows', () => {
      assert.equal(classifyKey('seed-meta:resilience'), 'mirror');
      assert.equal(classifyKey('seed-meta:economic:worldbank-techreadiness:v1'), 'mirror');
      assert.equal(isMirroredKey('seed-meta:health:china-coverage'), true);
    });
    it('still denies the other seed-pipeline bookkeeping', () => {
      for (const k of ['seed-routes:v1', 'seed-activated:economic', 'seed-lock:seed-forecasts']) {
        assert.equal(classifyKey(k), 'deny');
      }
    });
  });

  // Regression: `supply-chain:exposure:` (HYPHEN, distinct from the
  // underscored `supply_chain:`) has a scheduled batch seeder but was
  // mirrored nowhere under the old allowlist. Under the denylist it just
  // works — as does every other hyphen supply-chain family. (The old
  // allowlist deliberately excluded cost-shock / sector-dep / route-* as
  // request-varying read-through caches; with per-org DBs and a denylist
  // that distinction is no longer enforced here — accepted.)
  it('mirrors the hyphen-spelled supply-chain families', () => {
    assert.equal(classifyKey('supply-chain:exposure:US:27:v1'), 'mirror');
    assert.equal(classifyKey('supply-chain:cost-shock:US:hormuz:v1'), 'mirror');
  });

  // P14 Phase 2 tail / decision P17 — the AIS-results bridge namespace. A
  // SEPARATE concern from classifyKey (mirror classification): these are the
  // keys scripts/sync-ais-results.mjs copies from the shared "AIS results"
  // Upstash into each org's Upstash. The shared AIS deploy holds only its own
  // credentials and never writes into a tenant DB.
  describe('isAisResultsKey — the shared→org bridge namespace', () => {
    it('matches the chokepoint-transits canonical + its seed-meta', () => {
      assert.equal(isAisResultsKey('supply_chain:chokepoint_transits:v1'), true);
      assert.equal(isAisResultsKey('seed-meta:supply_chain:chokepoint_transits'), true);
    });
    it('does not match the per-org-computed transit summaries or anything else', () => {
      assert.equal(isAisResultsKey('supply_chain:transit-summaries:v1'), false);
      assert.equal(isAisResultsKey('supply_chain:portwatch:v1'), false);
      assert.equal(isAisResultsKey('supply_chain:corridorrisk:v1'), false);
      assert.equal(isAisResultsKey('relay:oref:history:v1'), false);
      assert.equal(isAisResultsKey(''), false);
      assert.equal(isAisResultsKey(null), false);
    });
    it('every bridge key is itself mirror-eligible (so operators see it once it lands in the org DB)', () => {
      // Includes the seed-meta — mirrored since 2026-09-26 so local
      // /api/health can grade freshness (see the seed-meta regression below).
      for (const k of AIS_RESULTS_KEYS) assert.equal(classifyKey(k), 'mirror');
    });
  });
});
