import { describe, expect, it } from 'vitest';
import { BURST, TokenBucket } from './rate-limit.ts';

describe('token bucket (D83)', () => {
  it('lets a burst of 20 through, then 10 per second', () => {
    const b = new TokenBucket(0);
    for (let i = 0; i < BURST; i++) expect(b.take(0)).toBe(true);
    expect(b.take(0)).toBe(false);
    expect(b.take(99)).toBe(false);
    expect(b.take(100)).toBe(true);
    expect(b.take(100)).toBe(false);
    // A quiet second refills 10, never above the burst.
    expect([...Array(11)].map(() => b.take(1100)).filter(Boolean)).toHaveLength(10);
    expect([...Array(25)].map(() => b.take(60_000)).filter(Boolean)).toHaveLength(BURST);
  });
});
