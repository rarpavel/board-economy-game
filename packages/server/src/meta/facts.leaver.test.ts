/** D158, scenario audit r2 group 2 M-3: who left with «Вийти» is last in the statistics, whatever the bot made of it. */
import { describe, expect, it } from 'vitest';
import { playOut } from '../play-out.test-util.ts';
import { extractFacts } from './facts.ts';

describe('the leaver is last', () => {
  it('the engine winner who left is ranked below everyone who played on', () => {
    const m = playOut(21);
    const ranking = m.state.result?.ranking ?? [];
    const first = ranking[0];
    const second = ranking[1];
    if (first === undefined || second === undefined) throw new Error('no ranking');
    const plain = extractFacts(m.journal, { left: [] });
    expect(plain.seats[first]?.place).toBe(1);
    const left = extractFacts(m.journal, { left: [{ seat: first, seq: 10 }] });
    expect(left.seats[first]?.exit).toBe('leave');
    expect(left.seats[first]?.place).toBe(ranking.length);
    expect(left.seats[second]?.place).toBe(1);
    // Places stay a permutation of 1..n.
    expect(left.seats.map((s) => s.place).sort()).toEqual(ranking.map((_, i) => i + 1));
  });
});
