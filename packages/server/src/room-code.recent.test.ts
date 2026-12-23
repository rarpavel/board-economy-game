/** Scenario audit r1 H-3, H-4: released codes read as recent for an hour, then are forgotten. */
import { describe, expect, it } from 'vitest';
import { RECENT_CODE_MS, RoomCodes } from './room-code.ts';

const rng = { int: (n: number) => n - 1 };

describe('recent room codes', () => {
  it('a released code is recent for an hour, a never-used one is not', () => {
    const codes = new RoomCodes(rng);
    const code = codes.claim();
    expect(codes.wasRecent(code, 0)).toBe(false);
    codes.release(code, 1_000);
    expect(codes.has(code)).toBe(false);
    expect(codes.wasRecent(code, 1_000 + RECENT_CODE_MS - 1)).toBe(true);
    expect(codes.wasRecent(code, 1_000 + RECENT_CODE_MS)).toBe(false);
    expect(codes.wasRecent('ABCDEF', 1_000)).toBe(false);
  });

  it('old entries are pruned on a later release', () => {
    const codes = new RoomCodes(rng);
    codes.release('AAAAAA', 0);
    codes.release('BBBBBB', RECENT_CODE_MS + 1);
    const released = (codes as unknown as { released: Map<string, number> }).released;
    expect([...released.keys()]).toEqual(['BBBBBB']);
  });
});
