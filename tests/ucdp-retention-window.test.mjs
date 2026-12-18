import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';

const root = resolve(import.meta.dirname, '..');

function readRepoFile(path) {
  return readFileSync(resolve(root, path), 'utf8');
}

describe('UCDP retained window is intentionally smaller than CII classification window', () => {
  it('keeps the CII scorer on a two-year UCDP classification window', () => {
    const scorer = readRepoFile('server/worldmonitor/intelligence/v1/get-risk-scores.ts');

    assert.match(
      scorer,
      /const UCDP_CLASSIFICATION_WINDOW_MS = 2 \* 365 \* 24 \* 60 \* 60 \* 1000;/,
      'CII scoring must continue to classify UCDP over the two-year heuristic window',
    );
  });

  it('guards the intentionally capped one-year Redis writer window', () => {
    // scripts/seed-ucdp-events.mjs is now the sole UCDP Redis writer —
    // ais-relay.cjs's writer-side UCDP_MAX_PAGES/UCDP_MAX_EVENTS (and the
    // seedUcdpEvents loop they bounded) moved out in P14 Phase 2 (session
    // 62 — see backlog doc-4 (was PLATFORM_ARCHITECTURE.md)). UCDP_TRAILING_WINDOW_MS stayed
    // behind in ais-relay.cjs (still checked below) because the separate
    // on-demand relay-reader shares it independently of the writer move.
    const standaloneSeed = readRepoFile('scripts/seed-ucdp-events.mjs');
    const relay = readRepoFile('scripts/ais-relay.cjs');

    assert.match(
      standaloneSeed,
      /const MAX_PAGES = 6;/,
      'standalone UCDP seed page cap changed; update this guard and public docs deliberately',
    );
    assert.match(
      standaloneSeed,
      /const MAX_EVENTS = 2000;/,
      'standalone UCDP seed event cap changed; update this guard and public docs deliberately',
    );
    assert.match(
      standaloneSeed,
      /const TRAILING_WINDOW_MS = 365 \* 24 \* 60 \* 60 \* 1000;/,
      'standalone UCDP seed retention changed; align with scorer or document the smaller window',
    );
    assert.match(
      relay,
      /const UCDP_TRAILING_WINDOW_MS = 365 \* 24 \* 60 \* 60 \* 1000;/,
      'relay reader UCDP retention changed; align with scorer or document the smaller window',
    );
  });

  it('guards the relay reader page cap', () => {
    const relay = readRepoFile('scripts/ais-relay.cjs');

    assert.match(
      relay,
      /const UCDP_RELAY_MAX_PAGES = 12;/,
      'public relay UCDP reader page cap changed; update this guard deliberately',
    );
  });
});
