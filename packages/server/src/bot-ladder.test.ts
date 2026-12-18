import type { MatchState } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { ladderOutcome } from './bot-ladder.ts';
import type { SeatRow } from './db/matches-repo.ts';

const human = (seat: number, userId: string | null = 'u1'): SeatRow => ({
  seat,
  userId,
  tokenHash: 'h',
  botLevel: null,
});
const bot = (seat: number): SeatRow => ({ seat, userId: null, tokenHash: null, botLevel: 'easy' });
const ended = (ranking: number[], reason = 'time'): MatchState =>
  ({ status: 'finished', result: { reason, ranking } }) as unknown as MatchState;

describe('#97 which match moves the ladder', () => {
  it('a solo match with bots: the human place of all players', () => {
    expect(ladderOutcome([bot(0), human(1), bot(2)], ended([2, 1, 0]))).toEqual({
      userId: 'u1',
      place: 2,
      players: 3,
    });
    // D156: a bankrupt human who reached the results counts (ranked after the others).
    expect(ladderOutcome([human(0), bot(1)], ended([1, 0], 'lastStanding'))?.place).toBe(2);
  });

  it('not: two humans, no bots, the human left (noHumans), no account, unfinished', () => {
    expect(ladderOutcome([human(0, 'a'), human(1, 'b'), bot(2)], ended([0, 1, 2]))).toBeNull();
    expect(ladderOutcome([human(0)], ended([0]))).toBeNull();
    expect(ladderOutcome([human(0), bot(1)], ended([1, 0], 'noHumans'))).toBeNull();
    expect(ladderOutcome([human(0, null), bot(1)], ended([0, 1]))).toBeNull();
    expect(ladderOutcome([human(0), bot(1)], null)).toBeNull();
    expect(
      ladderOutcome([human(0), bot(1)], {
        status: 'playing',
        result: null,
      } as unknown as MatchState),
    ).toBeNull();
  });
});
