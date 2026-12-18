import { describe, expect, it } from 'vitest';
import { JoinOptions, ServerMessage } from './index.ts';

describe('«Покликати друга» (#99 decisions 4–5)', () => {
  it('JoinOptions takes an optional invite id of 10 characters [0-9A-Za-z]', () => {
    const base = { protocolVersion: 8, matchId: 'm1' };
    expect(JoinOptions.safeParse({ ...base, invite: 'Ab3dE6gH9k' }).success).toBe(true);
    expect(JoinOptions.safeParse(base).success).toBe(true);
    for (const invite of ['short', 'Ab3dE6gH9k1', 'Ab3dE6gH9-', '', 42])
      expect(JoinOptions.safeParse({ ...base, invite }).success).toBe(false);
  });

  it('the calledIn notice carries the doubled turns, 1–2', () => {
    const notice = (n: unknown) =>
      ServerMessage.safeParse({ type: 'notice', seq: 3, notice: n }).success;
    expect(notice({ kind: 'calledIn', turns: 2 })).toBe(true);
    expect(notice({ kind: 'calledIn', turns: 0 })).toBe(false);
    expect(notice({ kind: 'calledIn', turns: 2, invite: 'Ab3dE6gH9k' })).toBe(false);
  });
});
