/**
 * Spec §25 З950: a quick check that the challenges still play through and stay a matter of skill. The real numbers
 * (300 matches per cell) are in docs/specs/950-challenges.md: `pnpm --filter @rollisle/bots challenges 300`.
 */
import { describe, expect, it } from 'vitest';
import { CHALLENGES, challengeById } from '@rollisle/protocol/challenges';
import { playChallenge } from './challenges.ts';

describe('challenge difficulty (З950)', () => {
  it(
    'the easy ones: playing for the goal passes, pressing anything does not',
    { timeout: 120_000 },
    () => {
      for (const id of ['group', 'build'] as const) {
        const c = challengeById(id);
        expect(playChallenge(c, 'thoughtful', 8).won, id).toBeGreaterThanOrEqual(4);
        expect(playChallenge(c, 'lucky', 8).won, id).toBeLessThanOrEqual(1);
      }
    },
  );

  it('every one plays to an end without a rejected action', { timeout: 120_000 }, () => {
    for (const c of CHALLENGES) expect(playChallenge(c, 'newbie', 1, 7).matches).toBe(1);
  });
});
