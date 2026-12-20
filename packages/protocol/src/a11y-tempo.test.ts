/** D209, D224 (spec 106 decision 6): the `a11yTempo` seat command and the additive `slow` message. */
import { describe, expect, it } from 'vitest';
import { SeatCommand, ServerMessage } from './index.ts';

describe('a11yTempo', () => {
  it('is a seat command without a payload', () => {
    expect(SeatCommand.safeParse({ type: 'a11yTempo' }).success).toBe(true);
    expect(SeatCommand.safeParse({ type: 'a11yTempo', seat: 1 }).success).toBe(false);
  });

  it('`slow` lists the seats with personal ×2 timers', () => {
    expect(ServerMessage.safeParse({ type: 'slow', seats: [] }).success).toBe(true);
    expect(ServerMessage.safeParse({ type: 'slow', seats: [0, 3] }).success).toBe(true);
    expect(ServerMessage.safeParse({ type: 'slow', seats: [5] }).success).toBe(false);
    expect(ServerMessage.safeParse({ type: 'slow', seats: [0], seq: 1 }).success).toBe(false);
  });

  it('presence stays as older clients read it: no `slow` key', () => {
    const seats = [{ seat: 0, control: 'human', connected: true, slow: true }];
    expect(ServerMessage.safeParse({ type: 'presence', seq: 3, seats }).success).toBe(false);
  });
});
