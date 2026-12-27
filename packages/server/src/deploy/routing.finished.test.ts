/**
 * Network audit r5 M1 (spec §25 З347): a finished match keeps its results room on its owner for the rematch window,
 * though its lease is not renewed after the end; past that window it is served here (the room answers 404).
 */
import { describe, expect, it } from 'vitest';
import { decideRoute, FINISHED_ROUTE_MS, type RouteRow } from './routing.ts';

const NOW = 1_000_000;
const finishedAgo = (ms: number): RouteRow => ({
  ownerMachine: 'm-old',
  leaseUntil: NOW - ms,
  status: 'finished',
});
const base = { self: 'm-new', draining: false, local: false, now: NOW };
const MATCH = { kind: 'match', matchId: 'x' } as const;

describe('a finished match of another machine (network audit r5 M1)', () => {
  it('goes to its owner while its results room can be open, here or on a draining machine', () => {
    for (const ago of [1, 10_000, FINISHED_ROUTE_MS - 1])
      for (const draining of [false, true])
        expect(decideRoute(MATCH, { ...base, draining, row: finishedAgo(ago) })).toEqual({
          kind: 'replay',
          target: { instance: 'm-old' },
        });
  });

  it('covers the longest results room: 60 s, a 45 s vote and the time to make the rematch', () => {
    expect(FINISHED_ROUTE_MS).toBeGreaterThanOrEqual(60_000 + 45_000 + 15_000);
  });

  it('is served here after that window, and an ended or abandoned match is never sent away', () => {
    expect(decideRoute(MATCH, { ...base, row: finishedAgo(FINISHED_ROUTE_MS) })).toEqual({
      kind: 'serve',
    });
    for (const status of ['abandoned', 'waiting'] as const)
      expect(decideRoute(MATCH, { ...base, row: { ...finishedAgo(1), status } })).toEqual({
        kind: 'serve',
      });
  });

  it('a finished match this process owns is served here', () => {
    expect(
      decideRoute(MATCH, { ...base, row: { ...finishedAgo(1), ownerMachine: 'm-new' } }),
    ).toEqual({ kind: 'serve' });
  });
});
