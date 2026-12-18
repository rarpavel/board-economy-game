/** #95 decision 2: the «Перша гра» role offers: the person gets the Builder, bots never (1 000 deals). */
import type { SeatId } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import { seededRng } from './rng.test-util.ts';

describe('Match.start with builderFor', () => {
  it('the Builder goes to that seat only, with another role beside it', () => {
    const setup = matchSetup(4, { limitMin: 20 });
    for (let seed = 1; seed <= 1000; seed++) {
      const rng = seededRng(seed);
      const person = (seed % 4) as SeatId;
      const m = Match.start(dealStart(setup, ['a', 'b', 'c', 'd'], rng), rng, person);
      const offers = m.state.rolePick?.offers ?? {};
      for (const seat of [0, 1, 2, 3] as const) {
        const pair = offers[seat];
        expect(pair).toBeDefined();
        if (seat === person) {
          expect(pair?.[0]).toBe('builder');
          expect(pair?.[1]).not.toBe('builder');
        } else expect(pair).not.toContain('builder');
      }
    }
  });
});
