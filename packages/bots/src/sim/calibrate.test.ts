import { describe, expect, it } from 'vitest';
import { createMediumBot } from '../medium.ts';
import { ANIM_OVERLAP, calibrate } from './calibrate.ts';
import { runMatch } from './match.ts';
import { seededRng } from './rng.ts';

const bots = () => [createMediumBot(), createMediumBot(), createMediumBot()];

describe('calibration (issue #59)', () => {
  it('shorter animations leave room for more rounds; the match is the same up to the limit', () => {
    const base = runMatch({ players: 3, limitMin: 20, bots: bots() }, seededRng(4));
    const fast = runMatch(
      { players: 3, limitMin: 20, bots: bots(), anim: ANIM_OVERLAP },
      seededRng(4),
    );
    expect(fast.state.round).toBeGreaterThanOrEqual(base.state.round);
    expect(fast.journal.slice(0, 200)).toEqual(base.journal.slice(0, 200));
  });

  it('a per-kind decision scale changes what «Запас» pays for', () => {
    const slow = { players: 3, limitMin: 20, decisionSec: 30 } as const;
    const full = runMatch({ ...slow, bots: bots() }, seededRng(6));
    const people = runMatch(
      { ...slow, bots: bots(), decisionScale: { roll: 0.4, card: 0.75 } },
      seededRng(6),
    );
    const defaults = (r: typeof full): number => r.seats.reduce((a, s) => a + s.defaultTurns, 0);
    expect(defaults(people)).toBeLessThan(defaults(full));
  });

  it('prints every section of the report', () => {
    const lines: string[] = [];
    calibrate(1, seededRng(1), (l) => lines.push(l));
    const text = lines.join('\n');
    for (const h of [
      'Seats, rounds and roles by limit',
      'Traveler (D140)',
      'never builds',
      'Hardball 90 min',
      'Simple role',
      'Easy bot',
      'Slow tables',
      'Rounds per 40-min match',
    ])
      expect(text).toContain(h);
  }, 120_000);
});
