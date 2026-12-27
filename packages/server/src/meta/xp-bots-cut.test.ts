/** Retention audit r3 L7 (spec §25 З443): the breakdown marks when the bots-only ×0.6 of the day set the XP. */
import { describe, expect, it } from 'vitest';
import type { SeatId } from '@rollisle/engine';
import type { MatchFacts, SeatFacts } from './facts.ts';
import { seatXp, type HumanContext, type MatchContext } from './xp.ts';

const MIN = 60_000;
const seat: SeatFacts = {
  seat: 0 as SeatId,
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
};
const facts: MatchFacts = { rounds: 20, reason: 'time', seats: [seat] };
const match = (clockMs: number): MatchContext => ({
  clockMs,
  limitMin: 40,
  firstGame: false,
  trainingTempo: false,
  callFriend: false,
});
const human = (botsOnlyOrdinalToday: number | null): HumanContext => ({
  seat: 0 as SeatId,
  turnsSubstituted: 0,
  finishedBefore: 5,
  friendInMatch: false,
  joinedBotSeat: false,
  botsOnlyOrdinalToday,
  linked: true,
  deviceHash: 'd0',
});
const cut = (clockMs: number, nth: number | null) =>
  seatXp(facts, match(clockMs), human(nth)).breakdown.botsCut;

describe('botsCut', () => {
  it('the 4th bots-only match of the day on a full clock is cut by bots', () => {
    expect(cut(45 * MIN, 4)).toBe(true);
    expect(cut(30 * MIN, 4)).toBe(true); // min(0.75, 0.6): bots set it
  });
  it('not for the first three, not without bots, not when the clock cut deeper', () => {
    expect(cut(45 * MIN, 3)).toBeUndefined();
    expect(cut(45 * MIN, null)).toBeUndefined();
    expect(cut(20 * MIN, 4)).toBeUndefined(); // min(0.5, 0.6): the clock set it
  });
});
