/** #115 decision 7: the additive `league` message with a seat's weekly-league points. */
import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, ServerMessage } from './index.ts';

describe('league message', () => {
  it('carries 1–3 points; protocol stays 8 (additive)', () => {
    expect(PROTOCOL_VERSION).toBe(8);
    for (const points of [1, 2, 3])
      expect(ServerMessage.safeParse({ type: 'league', points }).success).toBe(true);
    for (const bad of [
      { type: 'league', points: 0 },
      { type: 'league', points: 4 },
      { type: 'league', points: 1.5 },
      { type: 'league', points: null },
      { type: 'league' },
      { type: 'league', points: 3, seat: 0 },
    ])
      expect(ServerMessage.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });
});
