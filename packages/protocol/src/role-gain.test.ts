/** D9: the additive `roleGain` message with the money a seat's role gave it («Роль: +N»). */
import { describe, expect, it } from 'vitest';
import { PROTOCOL_VERSION, ServerMessage } from './index.ts';

describe('roleGain message', () => {
  it('carries a positive whole amount; protocol stays 8 (additive)', () => {
    expect(PROTOCOL_VERSION).toBe(8);
    for (const amount of [1, 30, 1250])
      expect(ServerMessage.safeParse({ type: 'roleGain', amount }).success).toBe(true);
    for (const bad of [
      { type: 'roleGain', amount: 0 },
      { type: 'roleGain', amount: -5 },
      { type: 'roleGain', amount: 1.5 },
      { type: 'roleGain' },
      { type: 'roleGain', amount: 30, seat: 0 },
    ])
      expect(ServerMessage.safeParse(bad).success).toBe(false);
  });
});
