/**
 * The moments of a match a source of fixed dice is asked for (`Rng.at`, spec §25 З1020). A moment names whose roll it is
 * and in which round, never how many actions came before, so two people with different choices still get the same dice.
 */
import type { MatchState, SeatId } from '@rollisle/engine';

/** Dice, spare dice and a reshuffle of one roll: the round, the seat to move and which of its rolls it is. */
export function rollMoment(s: Pick<MatchState, 'round' | 'turn'>): string {
  return `roll:${s.round}:${s.turn?.seat ?? '-'}:${s.turn?.rollsThisTurn ?? 0}`;
}

/** The order of the cards for everyone at the start of a round. */
export const globalMoment = (s: Pick<MatchState, 'round'>): string => `global:${s.round}`;

/** One decision of one bot. */
export const botMoment = (s: Pick<MatchState, 'seq'>, seat: SeatId): string =>
  `bot:${s.seq}:${seat}`;
