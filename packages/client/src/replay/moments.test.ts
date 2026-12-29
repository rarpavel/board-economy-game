/** Spec §25 З790: a turning point opens on the turn that made it. */
import { describe, expect, it } from 'vitest';
import type { Moment } from '../match/story.ts';
import type { Replay } from '../net/matchReplay.ts';
import { momentFrame } from './moments.ts';

const board = [
  { kind: 'start' },
  { kind: 'property', group: 'A' },
  { kind: 'property', group: 'A' },
  { kind: 'property', group: 'B' },
];
type E = { type: string; payload: Record<string, unknown> };
const frame = (round: number, owners: (number | null)[], events: E[] = []) => ({
  batches: [{ seq: 1, events }],
  state: { round, cells: owners.map((owner) => ({ owner })) },
});
const rent = (from: number, to: number, amount: number, cause = 'rent'): E => ({
  type: 'MONEY',
  payload: { from, to, amount, cause },
});
const replay = {
  seat: 0,
  config: { board },
  frames: [
    frame(1, [null, null, null, null]),
    frame(1, [null, 1, null, null]),
    frame(2, [null, 1, null, null], [rent(0, 1, 90, 'trade'), rent(1, 0, 90)]),
    frame(2, [null, 1, 1, null], [rent(0, 1, 90)]),
    frame(2, [null, 1, 1, null]),
    frame(3, [null, 1, 1, null], [{ type: 'BANKRUPT', payload: { seat: 2 } }]),
    frame(3, [null, 1, 1, null], [{ type: 'BANKRUPT', payload: { seat: 0 } }]),
    frame(3, [null, 1, 1, null]),
  ],
} as unknown as Replay;

describe('where a turning point is', () => {
  it.each<[string, Moment, number]>([
    ['the rent paid', { kind: 'paid', round: 2, seat: 1, cell: 1, amount: 90 }, 3],
    ['the rent received', { kind: 'got', round: 2, seat: 1, cell: 1, amount: 90 }, 2],
    ['the group made whole', { kind: 'group', round: 2, seat: 1, group: 'A', amount: 5 }, 3],
    ['the own bankruptcy', { kind: 'bankrupt', round: 3 }, 6],
    ['the lead: the end of its round', { kind: 'lead', round: 2, seat: 1 }, 4],
    [
      'a rent not found: the end of its round',
      { kind: 'paid', round: 2, seat: 1, cell: 1, amount: 7 },
      4,
    ],
    ['a round that is not there: the end', { kind: 'lead', round: 9, seat: 1 }, 7],
  ])('%s', (_, m, at) => {
    expect(momentFrame(replay, m)).toBe(at);
  });
});
