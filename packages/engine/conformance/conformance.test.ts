/**
 * Conformance runner (issue #16): feeds golden journals into the TS reducer and compares the state after every
 * action with the reference (docs/architecture.md, tools/README.md "Golden replays").
 *
 * - `pnpm --filter @rollisle/engine test` runs the committed subset (repo root golden/).
 * - `pnpm --filter @rollisle/engine conformance:full` runs GOLDEN_DIR (the full corpus from
 *   `python3 tools/golden-export/export.py full --out DIR`), reports and fails on any mismatch.
 * - Journals the engine cannot pass yet are listed in known-failures.json with the first failing seq. The test
 *   fails if a journal regresses (fails earlier) or newly passes while still listed; `conformance:update` rewrites
 *   the list. Nothing is skipped.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from '../src/config.ts';
import { reduce } from '../src/reduce.ts';
import type { MatchState } from '../src/types/state.ts';
import {
  comparable,
  diffPaths,
  fromReference,
  toEngineAction,
  type GoldenEntry,
  type GoldenHeader,
} from './reference.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const FULL = process.env['GOLDEN_DIR'];
const DIR = FULL ?? join(HERE, '..', '..', '..', 'golden');
const KNOWN_FILE = join(HERE, 'known-failures.json');
const UPDATE = process.env['CONFORMANCE_UPDATE'] === '1';
if (UPDATE && FULL)
  throw new Error('conformance:update rewrites the list for golden/ only; unset GOLDEN_DIR');

interface Mismatch {
  journal: string;
  seq: number;
  action: string;
  detail: string[];
}

function load(file: string): { header: GoldenHeader; entries: GoldenEntry[] } {
  const lines = gunzipSync(readFileSync(join(DIR, file)))
    .toString('utf8')
    .split('\n')
    .filter((l) => l.length > 0)
    .map((l) => JSON.parse(l) as unknown);
  return { header: lines[0] as GoldenHeader, entries: lines.slice(1, -1) as GoldenEntry[] };
}

/** Replays one journal; returns the first mismatch or null when every entry conforms. */
function replay(file: string): Mismatch | null {
  const { header, entries } = load(file);
  let state: MatchState | null = null;
  for (const e of entries) {
    const action = toEngineAction(e.action);
    // SYS_START has no previous state; the engine's start handling decides what it reads from it.
    const result = reduce(state as MatchState, action);
    const where = {
      journal: header.id,
      seq: e.seq,
      action: JSON.stringify(e.action).slice(0, 300),
    };
    if (!e.ok) {
      if (result.ok || result.error !== e.error) {
        return {
          ...where,
          detail: [`expected reject ${e.error}, got ${result.ok ? 'ok' : result.error}`],
        };
      }
      continue;
    }
    if (!result.ok) return { ...where, detail: [`expected ok, got reject ${result.error}`] };
    const expected = fromReference(e.state, result.state.config);
    const actual = comparable(result.state);
    const diff = diffPaths(expected, actual);
    if (diff.length > 0) return { ...where, detail: diff };
    state = result.state;
  }
  return null;
}

const files = readdirSync(DIR)
  .filter((f) => f.endsWith('.jsonl.gz'))
  .sort();
const known = JSON.parse(readFileSync(KNOWN_FILE, 'utf8')) as Record<string, number>;
const format = (m: Mismatch): string =>
  `${m.journal} seq ${m.seq} ${m.action}\n  ${m.detail.join('\n  ')}`;

describe(`golden conformance (${FULL ? 'full corpus' : 'committed subset'}, ${files.length} journals)`, () => {
  it('has journals to replay', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  if (FULL || UPDATE) {
    it('every journal conforms', () => {
      const failures = files.map(replay).filter((m): m is Mismatch => m !== null);
      if (UPDATE) {
        const next = Object.fromEntries(failures.map((m) => [m.journal, m.seq]));
        writeFileSync(KNOWN_FILE, JSON.stringify(next, null, 2) + '\n');
      }
      const summary = failures.slice(0, 20).map(format).join('\n');
      if (!UPDATE)
        expect(failures, `${failures.length}/${files.length} journals fail\n${summary}`).toEqual(
          [],
        );
    });
    return;
  }

  for (const file of files) {
    const id = file.replace(/\.jsonl\.gz$/, '');
    it(id, () => {
      const m = replay(file);
      const listed = known[id];
      if (listed === undefined) {
        expect(m, m ? format(m) : '').toBeNull();
        return;
      }
      expect(
        m,
        `${id} now conforms: remove it from known-failures.json (pnpm conformance:update)`,
      ).not.toBeNull();
      expect(
        m?.seq ?? Infinity,
        `regressed: first mismatch before seq ${listed}\n${m ? format(m) : ''}`,
      ).toBeGreaterThanOrEqual(listed);
    });
  }

  it('maps every reference state of the committed journals (fromReference)', () => {
    for (const file of FULL ? [] : files) {
      const { header, entries } = load(file);
      const config = createRulesetConfig(header.limitMin, header.players);
      for (const e of entries) {
        if (!e.ok) continue;
        const s = fromReference(e.state, config);
        expect(s.seq).toBe(e.seq);
        expect(s.cells).toHaveLength(32);
        expect(s.seats).toHaveLength(header.players);
        expect(s.seats.every((p) => Number.isSafeInteger(p.cash) && p.cash >= 0)).toBe(true);
        expect(
          s.deck.drawPile.length + s.deck.discard.length + (s.cardChoice ? 1 : 0),
        ).toBeLessThanOrEqual(20);
        if (s.status === 'finished') expect(s.result?.ranking).toHaveLength(header.players);
      }
    }
  });

  it('known-failures.json lists only committed journals', () => {
    const ids = new Set(files.map((f) => f.replace(/\.jsonl\.gz$/, '')));
    expect(Object.keys(known).filter((k) => !ids.has(k))).toEqual([]);
  });
});
