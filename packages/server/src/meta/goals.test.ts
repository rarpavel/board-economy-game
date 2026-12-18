/** #114: the pool, the deterministic choice and one progress check per goal (decisions 1, 3, 4). */
import { describe, expect, it } from 'vitest';
import type { SeatFacts } from './facts.ts';
import {
  GOALS,
  goalDef,
  goalOrder,
  pickGoals,
  previousWeek,
  replacementGoal,
  type GoalGain,
  type GoalInput,
} from './goals.ts';
import { weekKey } from './time.ts';

const FACTS: SeatFacts = {
  seat: 0,
  place: 2,
  role: null,
  cash: 1000,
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
  maxedGroups: [],
  tradeCompletedGroups: [],
  maxInfra: 0,
  levelsBuilt: 0,
  fairLevelsBuilt: 0,
  rentReceived: 0,
  mortgages: 0,
};

const input = (facts: Partial<SeatFacts> = {}, over: Partial<Omit<GoalInput, 'facts'>> = {}) => ({
  facts: { ...FACTS, ...facts },
  players: 4,
  people: false,
  friendInMatch: false,
  rematch: false,
  invitedFriendFinished: false,
  ...over,
});
const gain = (id: string, i: GoalInput): GoalGain => {
  const def = goalDef(id);
  if (def === undefined) throw new Error(id);
  return def.gain(i);
};
const moved = (id: string, i: GoalInput): boolean => {
  const g = gain(id, i);
  return 'add' in g ? g.add > 0 : g.keys.length > 0;
};
const KEY = 'test-key';

describe('the pool (decision 1)', () => {
  it('W01–W10 «Гра», W11–W14 «Разом»; W15 is gone; W13, W14 wait for the room', () => {
    expect(GOALS.map((g) => g.id)).toEqual(
      Array.from({ length: 14 }, (_, i) => `W${String(i + 1).padStart(2, '0')}`),
    );
    expect(GOALS.filter((g) => g.group === 'game')).toHaveLength(10);
    expect(GOALS.filter((g) => !g.offered).map((g) => g.id)).toEqual(['W13', 'W14']);
  });
});

describe('selection (decision 3)', () => {
  it('is deterministic, always 2 «Гра» + 1 «Разом», and differs between players and weeks', () => {
    const a = pickGoals(KEY, 'user-a', '2027-W10', []);
    expect(pickGoals(KEY, 'user-a', '2027-W10', [])).toEqual(a);
    expect(a.slice(0, 2).every((id) => goalDef(id)?.group === 'game')).toBe(true);
    expect(goalDef(a[2] ?? '')?.group).toBe('together');
    expect(new Set(a).size).toBe(3);
    const many = new Set<string>();
    for (let i = 0; i < 40; i++) many.add(pickGoals(KEY, `u${i}`, '2027-W10', []).join());
    expect(many.size).toBeGreaterThan(10);
  });

  it('never repeats last week’s goals', () => {
    for (let i = 0; i < 50; i++) {
      const last = pickGoals(KEY, `u${i}`, '2027-W09', []);
      const now = pickGoals(KEY, `u${i}`, '2027-W10', last);
      expect(now.filter((id) => last.includes(id))).toEqual([]);
    }
  });

  it('offers only goals the room can feed (W13, W14 not yet)', () => {
    for (let i = 0; i < 50; i++)
      expect(goalOrder(KEY, `u${i}`, '2027-W10', 'together').sort()).toEqual(['W11', 'W12']);
  });

  it('a replacement is the next «Гра» goal outside the excluded ids', () => {
    const order = goalOrder(KEY, 'user-a', '2027-W10', 'game');
    const exclude = order.slice(0, 3);
    expect(replacementGoal(KEY, 'user-a', '2027-W10', exclude)).toBe(order[3]);
    expect(replacementGoal(KEY, 'user-a', '2027-W10', order)).toBeNull();
  });

  it('previous week across a year with 53 weeks', () => {
    expect(previousWeek('2027-W10')).toBe('2027-W09');
    expect(previousWeek('2027-W01')).toBe('2026-W53');
    expect(previousWeek('2026-W01')).toBe('2025-W52');
    // Against the week of a date 7 days earlier, over two years of Mondays.
    for (let t = Date.UTC(2026, 0, 5); t < Date.UTC(2028, 0, 5); t += 7 * 86_400_000) {
      const key = weekKey(new Date(t), null);
      expect(previousWeek(key)).toBe(weekKey(new Date(t - 7 * 86_400_000), null));
    }
  });
});

describe('progress: one trigger and one non-trigger per goal (decision 4)', () => {
  const people = { people: true };
  it.each<
    [
      string,
      Partial<SeatFacts>,
      Partial<Omit<GoalInput, 'facts'>>,
      Partial<SeatFacts>,
      Partial<Omit<GoalInput, 'facts'>>,
    ]
  >([
    ['W02', { groupsCompleted: ['A'] }, {}, {}, {}],
    ['W03', { auctionsWon: 1 }, {}, { auctionsWon: 1, declinedAuctionsWon: 1 }, {}],
    ['W04', { tradesCompleted: 1 }, {}, {}, {}],
    ['W05', { levelsBuilt: 2 }, {}, {}, {}],
    ['W06', { place: 2 }, { players: 3 }, { place: 1 }, { players: 2 }],
    ['W07', { role: 'builder' }, {}, {}, {}],
    ['W08', { rentReceived: 4 }, {}, {}, {}],
    ['W09', { tradeCompletedGroups: ['A'] }, {}, { groupsCompleted: ['A'] }, {}],
    ['W10', { maxInfra: 2 }, {}, { maxInfra: 1 }, {}],
    ['W11', {}, { ...people, friendInMatch: true }, {}, { friendInMatch: true }],
    ['W12', {}, people, {}, {}],
    ['W13', {}, { ...people, rematch: true }, {}, { rematch: true }],
    ['W14', {}, { ...people, invitedFriendFinished: true }, {}, { invitedFriendFinished: true }],
  ])('%s', (id, yes, yesOver, no, noOver) => {
    expect(moved(id, input(yes, yesOver))).toBe(true);
    expect(moved(id, input(no, noOver))).toBe(false);
  });

  it('W01 counts every counted match; amounts carry over (W05 3 levels, W08 rents)', () => {
    expect(gain('W01', input())).toEqual({ add: 1 });
    expect(gain('W05', input({ levelsBuilt: 5 }))).toEqual({ add: 5 });
    expect(gain('W08', input({ rentReceived: 7 }))).toEqual({ add: 7 });
  });

  it('«Разом» goals ignore a match with one human (no people)', () => {
    for (const id of ['W11', 'W12', 'W13', 'W14'])
      expect(
        moved(
          id,
          input(
            {},
            { people: false, friendInMatch: true, rematch: true, invitedFriendFinished: true },
          ),
        ),
      ).toBe(false);
  });
});
