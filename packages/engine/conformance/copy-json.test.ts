/** #127: the reducer's copy of a state is exactly what a JSON round trip gives, in every state of the golden journals. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';
import { copyJson, reduce } from '../src/reduce.ts';
import type { MatchState } from '../src/types/state.ts';
import { toEngineAction, type GoldenEntry } from './reference.ts';

const DIR = join(import.meta.dirname, '..', '..', '..', 'golden');
const files = readdirSync(DIR).filter((f) => f.endsWith('.jsonl.gz'));

it('golden journals are there', () => {
  expect(files.length).toBeGreaterThan(0);
});

it.each(files)('%s', (file) => {
  const entries = gunzipSync(readFileSync(join(DIR, file)))
    .toString('utf8')
    .split('\n')
    .filter((l) => l.length > 0)
    .map((l) => JSON.parse(l) as unknown)
    .slice(1, -1) as GoldenEntry[];
  let state = null as unknown as MatchState;
  for (const e of entries) {
    const r = reduce(state, toEngineAction(e.action));
    if (!r.ok) continue;
    state = r.state;
    const copy = copyJson(state);
    // toStrictEqual tells a missing field from undefined; the text also covers the order of the fields.
    if (JSON.stringify(copy) !== JSON.stringify(state)) throw new Error(`differs at ${e.seq}`);
  }
  expect(copyJson(state)).toStrictEqual(JSON.parse(JSON.stringify(state)));
});

it('drops undefined, keeps null and has no negative zero, as JSON does', () => {
  const value = { a: undefined, b: null, c: [-0, { d: 'x', e: false }] };
  expect(copyJson(value)).toStrictEqual({ b: null, c: [0, { d: 'x', e: false }] });
});
