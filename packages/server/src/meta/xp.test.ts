/** #111 decisions 4–5: XP table of spec §12 / meta-game §2.2 and the anti-farm rules (stage D criterion). */
import { describe, expect, it } from 'vitest';
import type { SeatId } from '@rollisle/engine';
import type { MatchFacts, SeatFacts } from './facts.ts';
import { matchXp, seatXp, type HumanContext, type MatchContext } from './xp.ts';

const MIN = 60_000;

function seat(over: Partial<SeatFacts> = {}): SeatFacts {
  return {
    seat: 0,
    place: 3,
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
    ...over,
  };
}

const facts = (...seats: SeatFacts[]): MatchFacts => ({
  rounds: 20,
  reason: 'time',
  seats: seats.map((s, i) => ({ ...s, seat: i as SeatId })),
});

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
  deviceHash: 'd0',
  ...over,
});

const xp = (
  s: Partial<SeatFacts>,
  m: Partial<MatchContext> = {},
  h: Partial<HumanContext> = {},
): number => seatXp(facts(seat(s)), match(m), human(h)).xp;

describe('XP table (spec §12, meta-game §2.1–2.2)', () => {
  it('finished match 100; the first finished match ever 150', () => {
    expect(xp({})).toBe(100);
    expect(xp({}, {}, { finishedBefore: 0 })).toBe(150);
  });
  it('place bonuses +30 / +15 and the friend bonus +30 once', () => {
    expect(xp({ place: 1 })).toBe(130);
    expect(xp({ place: 2 })).toBe(115);
    expect(xp({ place: 1 }, {}, { friendInMatch: true })).toBe(160);
  });
  it('surrender before round 5 → 0; from round 5 the share of rounds, minimum 30 (D176)', () => {
    expect(xp({ exit: 'surrender', roundsPlayed: 4 })).toBe(0);
    expect(xp({ exit: 'surrender', roundsPlayed: 7 })).toBe(35);
    expect(xp({ exit: 'surrender', roundsPlayed: 5, turnsTotal: 5, turnsActive: 5 })).toBe(30);
  });
  it('bankrupt spectator and bankrupt who left get the share, plus place bonus (M2)', () => {
    expect(xp({ exit: 'bankrupt', roundsPlayed: 10 })).toBe(50);
    expect(xp({ exit: 'bankruptLeft', roundsPlayed: 2, place: 2 })).toBe(45);
  });
  it('a friend on a bot seat by «Покликати друга» gets the share formula (M4)', () => {
    expect(xp({ roundsPlayed: 12 }, {}, { joinedBotSeat: true })).toBe(60);
  });
  it('leaving the match → 0', () => {
    expect(xp({ exit: 'leave', place: 1 })).toBe(0);
  });
  it('own turns: 49% → 0, 50% → XP; substituted ≥ 50% → 0 (D176, D263)', () => {
    expect(xp({ turnsTotal: 100, turnsActive: 49 })).toBe(0);
    expect(xp({ turnsTotal: 100, turnsActive: 50 })).toBe(100);
    // 60 active turns, 10 played by the substitute: 50 own.
    expect(xp({ turnsTotal: 100, turnsActive: 60 }, {}, { turnsSubstituted: 10 })).toBe(100);
    expect(xp({ turnsTotal: 100, turnsActive: 100 }, {}, { turnsSubstituted: 50 })).toBe(0);
  });
  it('a timed-out turn without an action is not own; one action makes it own (D263)', () => {
    expect(xp({ turnsTotal: 10, turnsActive: 4 })).toBe(0);
    expect(xp({ turnsTotal: 10, turnsActive: 5 })).toBe(100);
  });
  it('newcomer in the first «Навчальний темп» match: 25% own turns suffice (D243)', () => {
    const s = { turnsTotal: 100, turnsActive: 25 };
    expect(xp(s, { trainingTempo: true }, { finishedBefore: 0 })).toBe(150);
    expect(xp(s, { trainingTempo: true }, { finishedBefore: 1 })).toBe(0);
    expect(
      xp({ turnsTotal: 100, turnsActive: 24 }, { trainingTempo: true }, { finishedBefore: 0 }),
    ).toBe(0);
  });
  it('the breakdown says why XP is zero', () => {
    const r = seatXp(facts(seat({ exit: 'leave' })), match(), human());
    expect(r.breakdown.zero).toBe('leave');
  });
});

describe('anti-farm (D243, D75, M1; stage D criterion)', () => {
  it('clock 20 min → ×0.5; 40 min and more → ×1', () => {
    expect(xp({}, { clockMs: 20 * MIN })).toBe(50);
    expect(xp({}, { clockMs: 40 * MIN })).toBe(100);
    expect(xp({}, { clockMs: 75 * MIN })).toBe(100);
    expect(xp({ place: 1 }, { clockMs: 30 * MIN })).toBe(97); // floor(130 × 0.75)
  });
  it('4th bots-only match of the local day → min(clock factor, 0.6), never the product', () => {
    expect(xp({}, {}, { botsOnlyOrdinalToday: 3 })).toBe(100);
    expect(xp({}, {}, { botsOnlyOrdinalToday: 4 })).toBe(60);
    expect(xp({}, { clockMs: 30 * MIN }, { botsOnlyOrdinalToday: 4 })).toBe(60); // min(0.75, 0.6)
    expect(xp({}, { clockMs: 20 * MIN }, { botsOnlyOrdinalToday: 4 })).toBe(50); // min(0.5, 0.6), not 0.3
  });
  it('«Перша гра» and a newcomer in their «Навчальний темп» get clock factor 1', () => {
    expect(xp({}, { clockMs: 12 * MIN, firstGame: true }, { finishedBefore: 0 })).toBe(150);
    expect(xp({}, { clockMs: 20 * MIN, trainingTempo: true }, { finishedBefore: 0 })).toBe(150);
    expect(xp({}, { clockMs: 20 * MIN, trainingTempo: true }, { finishedBefore: 3 })).toBe(50);
  });
  it('wins and progress count only at clock ≥ max(25% of the limit, 10 min)', () => {
    const at = (clockMs: number, limitMin: number) =>
      seatXp(facts(seat({ place: 1 })), match({ clockMs, limitMin }), human());
    expect(at(9 * MIN, 20).countedWin).toBe(false);
    expect(at(10 * MIN, 20).countedWin).toBe(true);
    expect(at(14 * MIN, 60).countedProgress).toBe(false);
    expect(at(15 * MIN, 60).countedProgress).toBe(true);
    expect(at(15 * MIN, 60).xp).toBeGreaterThan(0);
  });
  it('«Покликати друга» match: XP yes, counted win and league no (M4, D19)', () => {
    const r = matchXp(facts(seat({ place: 1 }), seat({ place: 2 })), match({ callFriend: true }), [
      human(),
      human({ seat: 1, deviceHash: 'd1' }),
    ]);
    expect(r[0]?.xp).toBe(130);
    expect(r[0]?.countedWin).toBe(false);
    expect(r[0]?.countedProgress).toBe(true);
    expect(r.every((x) => !x.leagueEligible)).toBe(true);
  });
  it('league needs two humans with ≥50% own turns on different devices, and a linked account', () => {
    const two = facts(seat({ place: 1 }), seat({ place: 2 }));
    const ok = matchXp(two, match(), [human(), human({ seat: 1, deviceHash: 'd1' })]);
    expect(ok.map((r) => r.leagueEligible)).toEqual([true, true]);
    const sameDevice = matchXp(two, match(), [human(), human({ seat: 1, deviceHash: 'd0' })]);
    expect(sameDevice.map((r) => r.leagueEligible)).toEqual([false, false]);
    const guest = matchXp(two, match(), [
      human({ linked: false }),
      human({ seat: 1, deviceHash: 'd1' }),
    ]);
    expect(guest.map((r) => r.leagueEligible)).toEqual([false, true]);
    const unknown = matchXp(two, match(), [
      human({ deviceHash: null }),
      human({ seat: 1, deviceHash: null }),
    ]);
    expect(unknown.map((r) => r.leagueEligible)).toEqual([false, false]);
    const idle = matchXp(facts(seat({ place: 1 }), seat({ place: 2, turnsActive: 9 })), match(), [
      human(),
      human({ seat: 1, deviceHash: 'd1' }),
    ]);
    expect(idle.map((r) => r.leagueEligible)).toEqual([false, false]);
  });
});
