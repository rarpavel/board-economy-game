/** D209, D224 (spec 106 decision 6): the `a11yTempo` seat command and the `slow` mark of a seat in `presence`. */
import { describe, expect, it } from 'vitest';
import { SeatCommand, ServerMessage } from './index.ts';

describe('a11yTempo', () => {
  it('is a seat command without a payload', () => {
    expect(SeatCommand.safeParse({ type: 'a11yTempo' }).success).toBe(true);
    expect(SeatCommand.safeParse({ type: 'a11yTempo', seat: 1 }).success).toBe(false);
  });

  it('presence marks a slow seat with `slow: true` and leaves the others without the key', () => {
    const seats = [
      { seat: 0, control: 'human', connected: true, slow: true },
      { seat: 1, control: 'human', connected: true },
    ];
    expect(ServerMessage.safeParse({ type: 'presence', seq: 3, seats }).success).toBe(true);
    const wrong = [{ seat: 0, control: 'human', connected: true, slow: false }];
    expect(ServerMessage.safeParse({ type: 'presence', seq: 3, seats: wrong }).success).toBe(false);
  });
});
