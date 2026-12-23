/** Spec §25 З7: friends on one network (other browser, same IP) make a league match, capped at 3 of the best 5. */
import { describe, expect, it } from 'vitest';
import type { SeatId } from '@rollisle/engine';
import type { MatchFacts, SeatFacts } from './facts.ts';
import { LEAGUE_BEST, LEAGUE_HOME_MAX, rankWeek, type LeagueMatch } from './league.ts';
import { matchXp, sameNetwork, type HumanContext, type MatchContext } from './xp.ts';

const MIN = 60_000;

const seatFacts = (seat: number, place: number): SeatFacts => ({
  seat: seat as SeatId,
  place,
  role: null,
  cash: 0,
  exit: 'finished',
  roundsPlayed: 20,
  turnsTotal: 20,
  turnsActive: 20,
  propertiesBought: 0,
  auctionsWon: 0,
  declinedAuctionsWon: 0,
  tradesCompleted: 0,
  groupsCompleted: [],
  maxFullGroups: 0,
  maxInfra: 0,
  levelsBuilt: 0,
  fairLevelsBuilt: 0,
  rentReceived: 0,
  mortgages: 0,
});

const facts: MatchFacts = { rounds: 20, reason: 'time', seats: [seatFacts(0, 1), seatFacts(1, 2)] };

const match = (over: Partial<MatchContext> = {}): MatchContext => ({
  clockMs: 45 * MIN,
  limitMin: 40,
  firstGame: false,
  trainingTempo: false,
  callFriend: false,
  ...over,
});

const human = (over: Partial<HumanContext> = {}): HumanContext => ({
  seat: 0,
  turnsSubstituted: 0,
  finishedBefore: 5,
  friendInMatch: false,
  joinedBotSeat: false,
  botsOnlyOrdinalToday: null,
  linked: true,
  deviceHash: 'ua1.home',
  ...over,
});

describe('sameNetwork (З7)', () => {
  it('another user agent on the same IP part; a dotless hash has no network', () => {
    expect(sameNetwork('ua1.net', 'ua2.net')).toBe(true);
    expect(sameNetwork('ua1.net', 'ua1.net')).toBe(false);
    expect(sameNetwork('ua1.net', 'ua2.other')).toBe(false);
    expect(sameNetwork('d0', 'd1')).toBe(false);
  });
});

describe('home league match (З7)', () => {
  const pair = (
    a: Partial<HumanContext>,
    b: Partial<HumanContext>,
    m: Partial<MatchContext> = {},
  ) => matchXp(facts, match(m), [human(a), human({ seat: 1, deviceHash: 'ua2.home', ...b })]);

  it('friends on one network: both eligible and marked home', () => {
    const r = pair({ friendSeats: [1] }, { friendSeats: [0] });
    expect(r.map((x) => x.leagueEligible)).toEqual([true, true]);
    expect(r.map((x) => x.leagueHome)).toEqual([true, true]);
    expect(r.map((x) => x.leagueSkip)).toEqual([null, null]);
  });

  it('one side of the friendship is enough (friendships are mutual)', () => {
    expect(pair({ friendSeats: [1] }, {}).map((x) => x.leagueEligible)).toEqual([true, true]);
  });

  it('not friends on one network: no league, reason «device»', () => {
    const r = pair({}, {});
    expect(r.map((x) => x.leagueEligible)).toEqual([false, false]);
    expect(r.map((x) => x.leagueSkip)).toEqual(['device', 'device']);
  });

  it('the same browser stays one device even between friends', () => {
    const r = pair({ friendSeats: [1] }, { deviceHash: 'ua1.home', friendSeats: [0] });
    expect(r.map((x) => x.leagueEligible)).toEqual([false, false]);
  });

  it('two networks: eligible and not home, friendship not needed', () => {
    const r = pair({}, { deviceHash: 'ua2.away' });
    expect(r.map((x) => [x.leagueEligible, x.leagueHome])).toEqual([
      [true, false],
      [true, false],
    ]);
  });

  it('the reasons: guest, short clock, own turns, «Покликати друга»', () => {
    expect(pair({ linked: false, friendSeats: [1] }, {}).map((x) => x.leagueSkip)).toEqual([
      'guest',
      null,
    ]);
    expect(pair({ friendSeats: [1] }, {}, { clockMs: 5 * MIN }).map((x) => x.leagueSkip)).toEqual([
      'short',
      'short',
    ]);
    expect(pair({ friendSeats: [1] }, {}, { callFriend: true }).map((x) => x.leagueSkip)).toEqual([
      'callFriend',
      'callFriend',
    ]);
    const idle = matchXp(
      { ...facts, seats: [seatFacts(0, 1), { ...seatFacts(1, 2), turnsActive: 5 }] },
      match(),
      [human({ friendSeats: [1] }), human({ seat: 1, deviceHash: 'ua2.home' })],
    );
    expect(idle.map((x) => x.leagueSkip)).toEqual(['people', 'ownTurns']);
  });

  it('left or surrendered early: no line; a newcomer with XP from 25% own turns hears «ownTurns»', () => {
    const early = matchXp(
      {
        ...facts,
        seats: [seatFacts(0, 1), { ...seatFacts(1, 2), exit: 'surrender', roundsPlayed: 3 }],
      },
      match(),
      [human({ friendSeats: [1] }), human({ seat: 1, deviceHash: 'ua2.home' })],
    );
    expect(early.map((x) => [x.leagueEligible, x.leagueSkip])).toEqual([
      [true, null],
      [false, null],
    ]);
    const newcomer = matchXp(
      { ...facts, seats: [seatFacts(0, 1), { ...seatFacts(1, 2), turnsActive: 8 }] },
      match({ trainingTempo: true }),
      [human({ friendSeats: [1] }), human({ seat: 1, deviceHash: 'ua2.away', finishedBefore: 0 })],
    );
    expect(newcomer[1]?.xp).toBeGreaterThan(0);
    expect(newcomer.map((x) => x.leagueSkip)).toEqual(['people', 'ownTurns']);
  });

  it('a bots-only match has no reason line', () => {
    expect(matchXp(facts, match(), [human()]).map((x) => x.leagueSkip)).toEqual([null]);
  });
});

describe('week cap of home matches (З7)', () => {
  const at = (h: number): Date => new Date(Date.UTC(2026, 11, 21, h));
  const m = (points: number, h: number, home = false): LeagueMatch => ({
    userId: 'u',
    points,
    win: points === 3,
    finishedAt: at(h),
    home,
  });

  it('at most 3 home matches among the best 5; the rest from other matches', () => {
    expect(LEAGUE_BEST).toBe(5);
    expect(LEAGUE_HOME_MAX).toBe(3);
    const week = [
      m(3, 1, true),
      m(3, 2, true),
      m(3, 3, true),
      m(3, 4, true),
      m(3, 5, true),
      m(1, 6),
      m(1, 7),
    ];
    const [row] = rankWeek(['u'], week);
    expect(row?.points).toBe(3 * 3 + 1 + 1);
    expect(row?.matches).toBe(7);
  });

  it('home matches only: 3 of them count', () => {
    const [row] = rankWeek(
      ['u'],
      [1, 2, 3, 4, 5].map((h) => m(3, h, true)),
    );
    expect(row?.points).toBe(9);
    // The tiebreak counts the wins of the first 3 home matches only.
    expect(row?.wins).toBe(3);
  });
});
