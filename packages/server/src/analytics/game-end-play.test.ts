import { describe, expect, it } from 'vitest';
import { EVENT_PROPS } from '@rollisle/protocol';
import { gameEndProps } from './meta-events.ts';
import { seatPlay, type SeatEnd } from '../meta/worker.ts';
import type { SeatFacts } from '../meta/facts.ts';

const end: SeatEnd = {
  userId: 'u1',
  matchId: 'm1',
  place: 2,
  players: 4,
  reason: 'clock',
  emergencyTime: false,
  realMin: 41,
  clockMin: 40,
  rounds: 18,
  xp: 120,
  leagueCounted: true,
  ownMovesShareBp: 9_000,
  isFirstMatch: false,
};

const facts: SeatFacts = {
  seat: 1,
  place: 2,
  role: null,
  cash: 900,
  exit: 'bankruptLeft',
  roundsPlayed: 12,
  turnsTotal: 12,
  turnsActive: 11,
  propertiesBought: 5,
  auctionsWon: 1,
  declinedAuctionsWon: 0,
  tradesCompleted: 2,
  groupsCompleted: [],
  maxFullGroups: 0,
  maxInfra: 1,
  levelsBuilt: 3,
  fairLevelsBuilt: 0,
  rentReceived: 400,
  mortgages: 1,
};

describe('game_end play counters', () => {
  it('carry the seat facts and pass the strict schema', () => {
    const props = gameEndProps({ ...end, play: seatPlay(facts) });
    expect(props).toMatchObject({
      exit: 'bankrupt_left',
      rounds_played: 12,
      properties_bought: 5,
      levels_built: 3,
      mortgages: 1,
      auctions_won: 1,
      trades_completed: 2,
    });
    expect(EVENT_PROPS.game_end.safeParse(props).success).toBe(true);
  });

  it('without facts the event keeps its old shape', () => {
    const props = gameEndProps(end);
    expect('exit' in props).toBe(false);
    expect(EVENT_PROPS.game_end.safeParse(props).success).toBe(true);
  });
});
