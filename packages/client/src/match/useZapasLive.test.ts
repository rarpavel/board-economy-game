import { describe, expect, it } from 'vitest';
import { zapasAfter } from './useZapasLive.ts';

describe('zapasAfter (scenario audit group 3 H3)', () => {
  it('holds the pool through the free time, then counts down to 0', () => {
    expect(zapasAfter(420_000, 12_000, 0)).toBe(420_000);
    expect(zapasAfter(420_000, 12_000, 12_000)).toBe(420_000);
    expect(zapasAfter(420_000, 12_000, 72_000)).toBe(360_000);
    expect(zapasAfter(420_000, 12_000, 10_000_000)).toBe(0);
  });

  it('a run that began before the message counts from its start', () => {
    expect(zapasAfter(300_000, -5_000, 0)).toBe(295_000);
  });
});
