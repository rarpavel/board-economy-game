/** #115 decisions 1–2: points of a match and the week's ranking. */
import { describe, expect, it } from 'vitest';
import { leaguePoints, rankWeek, type LeagueMatch } from './league.ts';

describe('points (decision 1)', () => {
  it('4 players 3/2/1/1, duel 3/1, 3 players 3/2/1', () => {
    expect([1, 2, 3, 4].map((p) => leaguePoints(p, 4, true, 10_000))).toEqual([3, 2, 1, 1]);
    expect([1, 2].map((p) => leaguePoints(p, 2, true, 10_000))).toEqual([3, 1]);
    expect([1, 2, 3].map((p) => leaguePoints(p, 3, true, 10_000))).toEqual([3, 2, 1]);
  });

  it('none without a league place: under 50% own turns (D176), or not league-eligible', () => {
    expect(leaguePoints(1, 4, true, 4_900)).toBeNull();
    expect(leaguePoints(2, 4, true, 5_000)).toBe(2);
    // call_friend, a guest seat or a short match all reach here as not eligible (#111 flags).
    expect(leaguePoints(1, 4, false, 10_000)).toBeNull();
  });
});

const at = (min: number) => new Date(Date.UTC(2027, 2, 1, 12, min));
const m = (userId: string, points: number, min: number, win = false): LeagueMatch => ({
  userId,
  points,
  win,
  finishedAt: at(min),
});

describe('week ranking (decision 2)', () => {
  it('sums the best 5 of 7 matches', () => {
    const [a] = rankWeek(
      ['a'],
      [1, 3, 2, 1, 3, 3, 2].map((p, i) => m('a', p, i)),
    );
    expect([a?.points, a?.matches]).toEqual([13, 7]);
  });

  it('ties: more wins first, then who reached the score earlier; a player without matches is last', () => {
    const rows = rankWeek(
      ['late', 'early', 'winner', 'idle'],
      [
        m('late', 3, 1),
        m('late', 1, 30),
        m('early', 2, 2),
        m('early', 2, 10),
        m('winner', 3, 5, true),
        m('winner', 1, 40),
      ],
    );
    expect(rows.map((r) => [r.userId, r.points, r.place])).toEqual([
      ['winner', 4, 1],
      ['early', 4, 2],
      ['late', 4, 3],
      ['idle', 0, 4],
    ]);
    expect(rows[1]?.reachedAt).toEqual(at(10));
  });
});
