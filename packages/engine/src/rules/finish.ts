/**
 * Time limit, the last round and the end of the match (engine-draft v9 §4.9; spec v9 §10; D157, D193, D220,
 * D228, D229, D237, D238, D261; edge #20).
 */
import type { MatchResult } from '../types/state.ts';
import {
  capital,
  cell,
  holdsAssets,
  isGone,
  live,
  need,
  owned,
  seat,
  type Ctx,
  type DraftState,
  emit,
} from './core.ts';

/**
 * Ranking: seats still in, by capital, then cash, then the later seat (edge #20); then eliminated seats, the later
 * one higher (D238). Lots of seats that are out and still unsold return to the bank (D237).
 */
export function finishMatch(s: DraftState, reason: MatchResult['reason']): void {
  const idx = live(s).sort(
    (a, b) => capital(s, b) - capital(s, a) || seat(s, b).cash - seat(s, a).cash || b - a,
  );
  const rest = s.seats
    .map((p) => p.seat)
    .filter((i) => holdsAssets(s, i) && !idx.includes(i) && !s.eliminated.includes(i));
  s.status = 'finished';
  s.result = { reason, ranking: [...idx, ...rest, ...[...s.eliminated].reverse()] };
  s.interrupts = [];
  s.turn = null;
  for (const p of s.seats) {
    if (!isGone(s, p.seat)) continue;
    for (const c of owned(s, p.seat)) {
      const x = cell(s, c);
      x.owner = null;
      x.mortgage = null;
      x.level = 0;
    }
  }
  emit(s, { type: 'MATCH_ENDED', payload: { reason } });
}

/**
 * D193, D228: the round in progress is the last one; if every live seat after the current one skips its turn, the
 * next round is the last. D229: open offers may still be accepted.
 */
export function timeLimitReached(ctx: Ctx): void {
  const { s } = ctx;
  // D261: the room holds the limit during the mini-deck reveal.
  need(!s.roundStart, 'WRONG_PHASE');
  need(s.status === 'playing' && !s.lastRound, 'WRONG_PHASE');
  s.lastRound = true;
  const t = s.turn;
  const rest = live(s).filter((i) => t !== null && i > t.seat);
  const last = t !== null && rest.every((i) => seat(s, i).skipTurns > 0);
  s.lastRoundEnds = last ? s.round + 1 : s.round;
  for (const o of Object.values(s.trades)) o.openedBeforeLimit = true;
  emit(s, { type: 'LAST_ROUND', payload: { endsAfterRound: s.lastRoundEnds } });
}

/** D220, D261: the room ran out of emergency time; the flag survives a restore. */
export function emergencyTime(ctx: Ctx): void {
  const { s } = ctx;
  need(s.status === 'playing', 'WRONG_PHASE');
  s.emergency = true;
  for (const p of s.seats) p.zapasLeftMs = 0;
  emit(s, { type: 'EMERGENCY_TIME', payload: {} });
}

/** D157: no humans left in the room. */
export function noHumans(ctx: Ctx): void {
  need(ctx.s.status === 'playing', 'WRONG_PHASE');
  finishMatch(ctx.s, 'noHumans');
}
