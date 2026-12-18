import { describe, expect, it, vi } from 'vitest';
import { loadLeague, markSummarySeen, parseLeague, parseSummary, resetsIn } from './league.ts';

const row = (userId: string, place: number, me = false) => ({
  userId,
  nick: userId,
  place,
  me,
  points: 9,
  wins: 2,
  matches: 4,
});

describe('league API (issue 115)', () => {
  it('parses rows, drops broken ones and reads resetsAt', () => {
    const v = parseLeague({
      tab: 'week',
      rows: [row('a', 1), row('b', 2, true), { userId: 'c', nick: 'c', place: -1 }],
      linkToCompete: false,
      resetsAt: '2026-12-21T00:00:00.000Z',
    });
    expect(v?.rows.map((r) => r.userId)).toEqual(['a', 'b']);
    expect(v?.rows[1]?.me).toBe(true);
    expect(v?.resetsAt).toBe(Date.parse('2026-12-21T00:00:00.000Z'));
    expect(parseLeague({ tab: 'month', rows: [] })).toBeNull();
    expect(parseLeague(null)).toBeNull();
  });

  it('summary: the top 3 get place and points, the rest only the count; no card without games', () => {
    expect(
      parseSummary({ card: { week: '2026-W51', top3: true, place: 2, points: 9, matches: 4 } }),
    ).toEqual({
      week: '2026-W51',
      place: 2,
      points: 9,
      matches: 4,
    });
    expect(
      parseSummary({
        card: { week: '2026-W51', top3: false, place: null, points: null, matches: 3 },
      }),
    ).toEqual({
      week: '2026-W51',
      place: null,
      points: null,
      matches: 3,
    });
    expect(parseSummary({ card: null })).toBeNull();
    expect(parseSummary({ card: { week: 'x', top3: false, matches: 3 } })).toBeNull();
  });

  it('resetsIn counts whole days and hours, never below zero', () => {
    const now = 0;
    expect(resetsIn(now + (2 * 24 + 4) * 3_600_000 + 59_000, now)).toEqual({ d: 2, h: 4 });
    expect(resetsIn(now - 1, now)).toEqual({ d: 0, h: 0 });
  });

  it('asks the tab with the bearer token; a failure reads as null; seen posts the week', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({ tab: 'all', rows: [], linkToCompete: true }),
    );
    expect(await loadLeague('http://s', 'tok', 'all', fetchFn)).toMatchObject({
      tab: 'all',
      linkToCompete: true,
    });
    expect(fetchFn.mock.calls[0]?.[0]).toBe('http://s/api/league?tab=all');
    const down = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    expect(await loadLeague('', 'tok', 'week', down)).toBeNull();
    const seen = vi.fn<typeof fetch>(async () => Response.json({ seen: true }));
    markSummarySeen('', 'tok', '2026-W51', seen);
    expect(JSON.parse(String(seen.mock.calls[0]?.[1]?.body))).toEqual({ week: '2026-W51' });
  });
});
