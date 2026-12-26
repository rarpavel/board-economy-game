/** Scenario audit r2 group 1 M-4 (З111): the host's `seats` command is bounded by the schema. */
import { describe, expect, it } from 'vitest';
import { HostCommand } from './room.ts';

describe('HostCommand seats', () => {
  it('takes 2–5 whole seats and nothing else', () => {
    for (const seats of [2, 3, 4, 5])
      expect(HostCommand.safeParse({ type: 'seats', seats }).success).toBe(true);
    for (const seats of [1, 6, 4.5, '4', null])
      expect(HostCommand.safeParse({ type: 'seats', seats }).success).toBe(false);
    expect(HostCommand.safeParse({ type: 'seats', seats: 4, extra: 1 }).success).toBe(false);
  });
});
