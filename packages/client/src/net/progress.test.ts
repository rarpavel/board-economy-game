import { describe, expect, it, vi } from 'vitest';
import { loadProgress, parseProgress } from './progress.ts';

describe('profile progress (UI redesign S9)', () => {
  it('keeps a valid answer and level 30 without a next level', () => {
    expect(parseProgress({ level: 4, stars: 0, xpTotal: 580, xp: 10, next: 270 })).toEqual({
      level: 4,
      stars: 0,
      xp: 10,
      next: 270,
    });
    expect(parseProgress({ level: 30, stars: 2, xp: 0, next: null })?.next).toBeNull();
  });
  it('drops broken answers', () => {
    expect(parseProgress(null)).toBeNull();
    expect(parseProgress({ level: 0, stars: 0, xp: 0, next: 150 })).toBeNull();
    expect(parseProgress({ level: 2, stars: 0, xp: 1.5, next: 150 })).toBeNull();
    expect(parseProgress({ level: 2, stars: 0, xp: 1, next: 0 })).toBeNull();
  });
  it('null without a server answer', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    expect(await loadProgress('http://x', 'tok', fetchFn)).toBeNull();
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe('http://x/api/profile/progress');
  });
});
