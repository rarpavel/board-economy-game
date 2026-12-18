import { describe, expect, it } from 'vitest';
import { ServerMessage } from './server.ts';

describe('timers message: «Запас» and turn budget (#66)', () => {
  const msg = {
    type: 'timers',
    seq: 3,
    clockMs: 1_000,
    limitMs: 2_400_000,
    deadlines: [{ scope: 'turnStep', seat: 1, msLeft: 29_500 }],
    zapas: [
      { seat: 0, msLeft: 360_000 },
      { seat: 1, msLeft: 0 },
    ],
    turnBudgetMs: 12_000,
    turnBudgetMsLeft: 7_250,
  };

  it('carries every seat «Запас» and the turn budget', () => {
    expect(ServerMessage.safeParse(msg).success).toBe(true);
    expect(ServerMessage.safeParse({ ...msg, turnBudgetMsLeft: null }).success).toBe(true);
    expect(ServerMessage.safeParse({ ...msg, zapas: [] }).success).toBe(true);
  });

  it('integers only, no negatives, at most 5 seats', () => {
    const bad = (over: object) => ServerMessage.safeParse({ ...msg, ...over }).success;
    expect(bad({ zapas: [{ seat: 0, msLeft: -1 }] })).toBe(false);
    expect(bad({ zapas: [{ seat: 0, msLeft: 0.5 }] })).toBe(false);
    expect(bad({ turnBudgetMsLeft: 1.5 })).toBe(false);
    expect(bad({ zapas: Array.from({ length: 6 }, (_, i) => ({ seat: i % 5, msLeft: 1 })) })).toBe(
      false,
    );
    expect(bad({ zapas: [{ seat: 0, msLeft: 1, extra: 1 }] })).toBe(false);
  });
});
