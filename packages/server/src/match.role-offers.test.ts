/**
 * D285 (scenario audit r1 group 5 H1): with bots at the table, no bot is offered a role a person holds a card for, so
 * in the D104 order a bot never takes the person's pick. With too few roles left, the usual draw stands.
 */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';

function offers(seats: number, seed: number, humans: readonly SeatId[]) {
  const rng = seededRng(seed);
  const order = Array.from({ length: seats }, (_, i) => `p${i}`);
  const m = Match.start(dealStart(matchSetup(seats), order, rng), rng, null, [], humans);
  const o = m.state.rolePick?.offers ?? {};
  return o as Partial<Record<SeatId, readonly [string, string]>>;
}

describe('role offers around the people (D285)', () => {
  it('one or two people with bots: no bot shares a role card with a person', () => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const humans of [[0], [2], [0, 3]] as SeatId[][]) {
        const o = offers(5, seed, humans);
        const held = new Set(humans.flatMap((s) => o[s] ?? []));
        for (let s = 0; s < 5; s++) {
          if (humans.includes(s as SeatId)) continue;
          const own = o[s as SeatId] ?? [];
          expect(own).toHaveLength(2);
          expect(own[0]).not.toBe(own[1]);
          expect(
            own.filter((r) => held.has(r)),
            `seed ${seed} seat ${s}`,
          ).toEqual([]);
        }
      }
    }
  });

  it('three people hold all six roles: bots keep the usual draw', () => {
    const o = offers(5, 7, [0, 1, 2]);
    expect(o[3]).toHaveLength(2);
    expect(o[4]).toHaveLength(2);
  });
});
