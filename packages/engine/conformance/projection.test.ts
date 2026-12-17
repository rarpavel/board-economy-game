/**
 * Projection property (#31, engine-draft v9 §7): for any reachable state and any viewer, the projection carries no
 * hidden data. Reachable states come from replaying the committed golden journals through the engine; fast-check
 * picks the journal, the step and the viewer.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { project, type Viewer } from '../src/project.ts';
import { reduce } from '../src/reduce.ts';
import type { SeatId } from '../src/types/config.ts';
import type { MatchState } from '../src/types/state.ts';
import { toEngineAction, type GoldenEntry } from './reference.ts';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'golden');

function states(file: string): MatchState[] {
  const lines = gunzipSync(readFileSync(join(DIR, file)))
    .toString('utf8')
    .split('\n')
    .filter((l) => l.length > 0)
    .map((l) => JSON.parse(l) as unknown);
  const out: MatchState[] = [];
  let s: MatchState | null = null;
  for (const e of lines.slice(1, -1) as GoldenEntry[]) {
    if (!e.ok) continue;
    const r = reduce(s as MatchState, toEngineAction(e.action));
    if (!r.ok) throw new Error(`${file} seq ${e.seq}: ${r.error}`);
    s = r.state;
    out.push(s);
  }
  return out;
}

const journals = readdirSync(DIR)
  .filter((f) => f.endsWith('.jsonl.gz'))
  .sort()
  .map(states);

const FORBIDDEN_KEYS = ['config', 'lastOfferId'];

function keys(x: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(x)) for (const v of x) keys(v, out);
  else if (typeof x === 'object' && x !== null) {
    for (const [k, v] of Object.entries(x)) {
      out.add(k);
      keys(v, out);
    }
  }
  return out;
}

function checkProjection(s: MatchState, viewer: Viewer): void {
  const p = project(s, viewer);
  const me = viewer.kind === 'seat' ? viewer.seat : null;
  const found = keys(p);
  for (const k of FORBIDDEN_KEYS) expect(found.has(k), `key ${k}`).toBe(false);
  // Deck and mini-deck: sizes only.
  expect(p.deck).toEqual({ drawPile: s.deck.drawPile.length, discard: s.deck.discard.length });
  expect(p.globalMiniDeck).toEqual({
    drawPile: s.globalMiniDeck.drawPile.length,
    discard: s.globalMiniDeck.discard.length,
  });
  // Trades: only the viewer's own.
  for (const o of Object.values(p.trades))
    expect(me !== null && (o.from === me || o.to === me)).toBe(true);
  const own = Object.values(s.trades).filter((o) => me !== null && (o.from === me || o.to === me));
  expect(Object.keys(p.trades).length).toBe(own.length);
  // Auction passes: only the auctioneer.
  const auctioneer = me !== null && s.seats[me]?.role === 'auctioneer';
  for (const x of p.interrupts) {
    if (x.kind === 'auction') expect('passed' in x).toBe(auctioneer);
  }
  // Role pick: only the viewer's own offer and pick.
  if (p.rolePick !== null) {
    const allowed = me === null ? [] : [String(me)];
    for (const k of Object.keys(p.rolePick.offers)) expect(allowed).toContain(k);
    for (const k of Object.keys(p.rolePick.picks)) expect(allowed).toContain(k);
  }
  // Nothing is over-hidden: the auctioneer sees `passed`, the viewer keeps its own role offer and pick.
  if (auctioneer) expect(p.interrupts).toEqual(s.interrupts);
  if (p.rolePick !== null && s.rolePick !== null && me !== null) {
    expect(p.rolePick.offers[me]).toEqual(s.rolePick.offers[me]);
    expect(p.rolePick.picks[me]).toEqual(s.rolePick.picks[me]);
  }
  // Everything public is passed through unchanged.
  const hidden = new Set([
    'config',
    'lastOfferId',
    'deck',
    'globalMiniDeck',
    'interrupts',
    'trades',
    'rolePick',
  ]);
  for (const [k, v] of Object.entries(s)) {
    if (!hidden.has(k)) expect((p as Record<string, unknown>)[k], k).toBe(v);
  }
  expect(Object.keys(p).sort()).toEqual(
    Object.keys(s)
      .filter((k) => !['config', 'lastOfferId'].includes(k))
      .sort(),
  );
}

const viewerArb = (n: number): fc.Arbitrary<Viewer> =>
  fc.oneof(
    fc.constant<Viewer>({ kind: 'spectator' }),
    fc.integer({ min: 0, max: n - 1 }).map((i): Viewer => ({ kind: 'seat', seat: i as SeatId })),
  );

describe('project(state, viewer) hides hidden state (§7)', () => {
  it('has reachable states', () => {
    expect(journals.flat().length).toBeGreaterThan(1000);
  });

  it('no projection of a reachable state leaks hidden data', () => {
    const arb = fc.integer({ min: 0, max: journals.length - 1 }).chain((j) => {
      const list = journals[j] ?? [];
      return fc.tuple(
        fc.constant(j),
        fc.integer({ min: 0, max: list.length - 1 }),
        viewerArb(list[0]?.seats.length ?? 2),
      );
    });
    fc.assert(
      fc.property(arb, ([j, k, viewer]) => {
        const s = journals[j]?.[k];
        if (s === undefined) throw new Error('no state');
        checkProjection(s, viewer);
      }),
      { numRuns: 2000 },
    );
  });

  it('covers role pick, auctions, trades and every viewer of every journal step exhaustively', () => {
    let auctions = 0;
    let trades = 0;
    let rolePicks = 0;
    for (const list of journals) {
      for (const s of list) {
        if (s.interrupts.some((x) => x.kind === 'auction')) auctions += 1;
        if (Object.keys(s.trades).length > 0) trades += 1;
        if (s.rolePick !== null && Object.keys(s.rolePick.offers).length > 0) rolePicks += 1;
        checkProjection(s, { kind: 'spectator' });
        for (const p of s.seats) checkProjection(s, { kind: 'seat', seat: p.seat });
      }
    }
    expect(auctions).toBeGreaterThan(0);
    expect(trades).toBeGreaterThan(0);
    expect(rolePicks).toBeGreaterThan(0);
  });
});
