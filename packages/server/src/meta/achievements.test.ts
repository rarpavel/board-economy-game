/** #113: every achievement has a trigger and a non-trigger (decision 4, with the D206 fixes of decision 3). */
import { describe, expect, it } from 'vitest';
import type { SeatFacts } from './facts.ts';
import {
  ACHIEVEMENT_IDS,
  ACHIEVEMENTS,
  achievementSteps,
  type AchievementInput,
} from './achievements.ts';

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

const input = (
  facts: Partial<SeatFacts> = {},
  over: Partial<Omit<AchievementInput, 'facts'>> = {},
): AchievementInput => ({
  facts: { ...FACTS, ...facts },
  countedWin: false,
  people: false,
  humans: 1,
  friends: [],
  newcomerOther: false,
  host: false,
  rematch: false,
  invitedFriendFinished: false,
  ...over,
});

/** The step this input makes for `id`, or undefined. */
const step = (id: string, i: AchievementInput) => achievementSteps(i).find((s) => s.id === id);
const people = { people: true, humans: 2 };

describe('the 30 definitions', () => {
  it('exactly 30: 15 game, 8 social, 7 collection', () => {
    expect(ACHIEVEMENTS).toHaveLength(30);
    expect(new Set(ACHIEVEMENT_IDS).size).toBe(30);
    const by = (g: string) => ACHIEVEMENTS.filter((a) => a.group === g).length;
    expect([by('game'), by('social'), by('collection')]).toEqual([15, 8, 7]);
  });

  it('«люди» achievements are S01–S04, S06–S08', () => {
    expect(ACHIEVEMENTS.filter((a) => a.humansOnly).map((a) => a.id)).toEqual([
      'S01',
      'S02',
      'S03',
      'S04',
      'S06',
      'S07',
      'S08',
    ]);
  });
});

describe('game achievements', () => {
  it('G01 any counted match; G15 counts every one up to 50', () => {
    expect(step('G01', input())).toMatchObject({ add: 1, target: 1 });
    expect(step('G15', input())).toMatchObject({ add: 1, target: 50 });
  });

  it('G02 needs a full group', () => {
    expect(step('G02', input({ groupsCompleted: ['B'] }))?.add).toBe(1);
    expect(step('G02', input())).toBeUndefined();
  });

  it('G03 needs a group with all objects at level 3', () => {
    expect(step('G03', input({ maxedGroups: ['A'] }))?.add).toBe(1);
    expect(step('G03', input({ groupsCompleted: ['A'], levelsBuilt: 8 }))).toBeUndefined();
  });

  it('G03 and G13 read older facts without the new fields as no progress', () => {
    const old: Partial<SeatFacts> = { groupsCompleted: ['A'] };
    const i = input(old);
    const newFields = new Set(['maxedGroups', 'tradeCompletedGroups']);
    const rest = Object.fromEntries(Object.entries(i.facts).filter(([k]) => !newFields.has(k)));
    const legacy = { ...i, facts: rest as unknown as SeatFacts };
    expect(step('G03', legacy)).toBeUndefined();
    expect(step('G13', legacy)).toBeUndefined();
  });

  it('G04 needs an auction the player did not open by declining (decision 3a)', () => {
    expect(step('G04', input({ auctionsWon: 1 }))?.add).toBe(1);
    expect(step('G04', input({ auctionsWon: 1, declinedAuctionsWon: 1 }))).toBeUndefined();
  });

  it('G05 counts only such auctions, toward 25', () => {
    expect(step('G05', input({ auctionsWon: 5, declinedAuctionsWon: 2 }))).toMatchObject({
      add: 3,
      target: 25,
    });
    expect(step('G05', input({ auctionsWon: 2, declinedAuctionsWon: 2 }))).toBeUndefined();
  });

  it('G06 one trade; G07 counts trades toward 25', () => {
    expect(step('G06', input({ tradesCompleted: 2 }))?.add).toBe(1);
    expect(step('G06', input())).toBeUndefined();
    expect(step('G07', input({ tradesCompleted: 2 }))).toMatchObject({ add: 2, target: 25 });
    expect(step('G07', input())).toBeUndefined();
  });

  it('G08 and G09 need a counted win', () => {
    expect(step('G08', input({ place: 1 }, { countedWin: true }))?.add).toBe(1);
    expect(step('G08', input({ place: 1 }, { countedWin: false }))).toBeUndefined();
    expect(step('G09', input({ place: 1 }, { countedWin: true }))).toMatchObject({
      add: 1,
      target: 10,
    });
    expect(step('G09', input())).toBeUndefined();
  });

  it('G10 fails after any mortgage', () => {
    expect(step('G10', input({ place: 1 }, { countedWin: true }))?.add).toBe(1);
    expect(step('G10', input({ place: 1, mortgages: 1 }, { countedWin: true }))).toBeUndefined();
    expect(step('G10', input({ mortgages: 0 }))).toBeUndefined();
  });

  it('G11 needs 2 full groups at once', () => {
    expect(step('G11', input({ maxFullGroups: 2 }))?.add).toBe(1);
    expect(step('G11', input({ maxFullGroups: 1, groupsCompleted: ['A', 'B'] }))).toBeUndefined();
  });

  it('G12 needs all 4 infrastructures at the same time', () => {
    expect(step('G12', input({ maxInfra: 4 }))?.add).toBe(1);
    expect(step('G12', input({ maxInfra: 3 }))).toBeUndefined();
  });

  it('G13 needs a set completed by a trade (decision 3b)', () => {
    expect(step('G13', input({ tradeCompletedGroups: ['C'] }))?.add).toBe(1);
    expect(
      step('G13', input({ groupsCompleted: ['C'], tradesCompleted: 1, fairLevelsBuilt: 2 })),
    ).toBeUndefined();
  });

  it('G14 collects the roles played', () => {
    expect(step('G14', input({ role: 'builder' }))).toMatchObject({
      kind: 'set',
      keys: ['builder'],
      target: 6,
    });
    expect(step('G14', input({ role: null }))).toBeUndefined();
  });
});

describe('social achievements («люди» gate)', () => {
  it('S01 needs a friend among the humans', () => {
    expect(step('S01', input({}, { ...people, friends: ['f'] }))?.add).toBe(1);
    expect(step('S01', input({}, { ...people, friends: [] }))).toBeUndefined();
    expect(step('S01', input({}, { people: false, friends: ['f'] }))).toBeUndefined();
  });

  it('S02 counts rematch matches toward 10', () => {
    expect(step('S02', input({}, { ...people, rematch: true }))).toMatchObject({
      add: 1,
      target: 10,
    });
    expect(step('S02', input({}, { ...people, rematch: false }))).toBeUndefined();
    expect(step('S02', input({}, { rematch: true }))).toBeUndefined();
  });

  it('S03 needs an invited friend who reached the results', () => {
    expect(step('S03', input({}, { ...people, invitedFriendFinished: true }))?.add).toBe(1);
    expect(step('S03', input({}, { ...people }))).toBeUndefined();
    expect(step('S03', input({}, { invitedFriendFinished: true }))).toBeUndefined();
  });

  it('S04 needs ≥4 humans', () => {
    expect(step('S04', input({}, { people: true, humans: 4 }))?.add).toBe(1);
    expect(step('S04', input({}, { people: true, humans: 3 }))).toBeUndefined();
    expect(step('S04', input({}, { people: false, humans: 4 }))).toBeUndefined();
  });

  it('S05 never progresses from a match (it counts friends)', () => {
    expect(
      step('S05', input({}, { ...people, friends: ['a', 'b', 'c', 'd', 'e'] })),
    ).toBeUndefined();
  });

  it('S06 counts hosted matches toward 10', () => {
    expect(step('S06', input({}, { ...people, host: true }))).toMatchObject({
      add: 1,
      target: 10,
    });
    expect(step('S06', input({}, { ...people, host: false }))).toBeUndefined();
    expect(step('S06', input({}, { host: true }))).toBeUndefined();
  });

  it('S07 needs another newcomer', () => {
    expect(step('S07', input({}, { ...people, newcomerOther: true }))?.add).toBe(1);
    expect(step('S07', input({}, { ...people }))).toBeUndefined();
    expect(step('S07', input({}, { newcomerOther: true }))).toBeUndefined();
  });

  it('S08 counts matches per friend', () => {
    expect(step('S08', input({}, { ...people, friends: ['f', 'g'] }))).toMatchObject({
      kind: 'perKey',
      keys: ['f', 'g'],
      target: 10,
    });
    expect(step('S08', input({}, { ...people }))).toBeUndefined();
    expect(step('S08', input({}, { friends: ['f'] }))).toBeUndefined();
  });
});

describe('collections', () => {
  const groups = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
  it.each(groups.map((g, n) => [`C0${String(n + 1)}`, g] as const))(
    '%s needs group %s complete, by core id',
    (id, g) => {
      expect(step(id, input({ groupsCompleted: [g] }))?.add).toBe(1);
      const other = groups.find((x) => x !== g) ?? 'A';
      expect(step(id, input({ groupsCompleted: [other] }))).toBeUndefined();
    },
  );

  it('C07 collects groups toward all 6', () => {
    expect(step('C07', input({ groupsCompleted: ['A', 'C'] }))).toMatchObject({
      kind: 'set',
      keys: ['A', 'C'],
      target: 6,
    });
    expect(step('C07', input())).toBeUndefined();
  });
});
