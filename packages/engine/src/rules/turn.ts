/**
 * Turn flow: passing the turn, rounds, dice, movement, «Старт», doubles, landing, END_TURN
 * (engine-draft v9 §2.1, §4.2; spec v9 §3–§5; D56, D197, D228, D233).
 */
import type { Action, Die } from '../types/actions.ts';
import type { SeatId } from '../types/config.ts';
import { drawCard, playCard } from './cards.ts';
import {
  ceilF,
  bp,
  cell,
  cellDef,
  charge,
  frac,
  mul,
  need,
  seat,
  type Ctx,
  type DraftState,
  roleDef,
  bankPays,
  emit,
} from './core.ts';
import { finishMatch } from './finish.ts';
import { rent } from './property.ts';
import { needSeat, needTurn } from './seat-guards.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

const BOARD_SIZE = 32;

/** Steps forward from `from` to `to` (0..31). */
export function stepsTo(from: number, to: number): number {
  return (((to - from) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
}

function jailCell(s: DraftState): number {
  return s.config.board.findIndex((d) => d.kind === 'jail');
}

/**
 * Gives the turn to the next live seat after `cur` (-1 = from the first seat). Wraps the round: the lasting
 * global ends with its round (D8), the last round ends the match (D193), every 6th round opens with the
 * mini-deck (Р4-К8, D233). A seat with skipTurns spends one (D197); its skipped turn still counts (D56).
 */
export function startNextTurn(s: DraftState, cur: number): void {
  let from = cur;
  for (;;) {
    const nxt = s.seats.find((p) => p.status === 'active' && p.seat > from);
    if (nxt === undefined) {
      if (s.globalEvent !== null && s.globalEvent.expiresAtEndOfRound === s.round) {
        s.globalEvent = null;
      }
      if (s.lastRound && s.lastRoundEnds !== null && s.round >= s.lastRoundEnds) {
        finishMatch(s, 'time');
        return;
      }
      s.round += 1;
      s.globalsThisRound = [];
      emit(s, { type: 'ROUND_STARTED', payload: { round: s.round } });
      if (s.round % s.config.globalMiniDeckEveryRounds === 0) {
        s.roundStart = true;
        s.turn = null;
        return;
      }
      from = -1;
      continue;
    }
    s.globalTurn += 1;
    if (nxt.skipTurns > 0) {
      nxt.skipTurns -= 1;
      emit(s, { type: 'TURN_SKIPPED', payload: { seat: nxt.seat } });
      from = nxt.seat;
      continue;
    }
    s.turn = {
      seat: nxt.seat,
      phase: 'preRoll',
      rollsThisTurn: 0,
      lastRoll: null,
      pendingExtraRoll: false,
      turnId: s.globalTurn,
    };
    emit(s, { type: 'TURN_STARTED', payload: { seat: nxt.seat, turnId: s.globalTurn } });
    return;
  }
}

export function endTurn(s: DraftState): void {
  const t = s.turn;
  if (t === null) throw new Error('invariant: endTurn without a turn');
  const p = seat(s, t.seat);
  p.doublesInTurn = 0;
  p.fairDiscountThisTurn = false;
  p.turnsTaken += 1;
  startNextTurn(s, t.seat);
}

export function sendToJail(s: DraftState, i: SeatId): void {
  const p = seat(s, i);
  p.position = jailCell(s);
  p.jail = { turnsServed: 0 };
  p.doublesInTurn = 0;
  if (s.turn !== null) s.turn.pendingExtraRoll = false;
  emit(s, { type: 'JAILED', payload: { seat: i } });
}

/** Moves forward; passing or reaching «Старт» from behind pays the bonus (+ traveler, Р6-К8), then lands. */
export function move(ctx: Ctx, i: SeatId, steps: number): void {
  const { s } = ctx;
  const p = seat(s, i);
  const old = p.position;
  const next = (old + steps) % BOARD_SIZE;
  if (next < old) {
    const extra = p.role === 'traveler' ? roleDef(s, 'traveler').passStartExtra : 0;
    bankPays(s, i, s.config.passStartBonus + extra, 'passStart');
  }
  p.position = next;
  emit(s, { type: 'MOVED', payload: { seat: i, from: old, to: next, steps } });
  land(ctx, i);
}

function land(ctx: Ctx, i: SeatId): void {
  const { s } = ctx;
  const p = seat(s, i);
  const c = p.position;
  const t = s.turn;
  if (t === null) throw new Error('invariant: landing without a turn');
  t.phase = 'postRoll';
  const def = cellDef(s, c);
  switch (def.kind) {
    case 'property':
    case 'infra': {
      const x = cell(s, c);
      if (x.owner === null) t.phase = 'awaitBuy';
      else if (x.owner !== i && x.mortgage === null) {
        charge(s, i, x.owner, rent(s, c), 'rent', { kind: 'postRoll' });
      }
      return;
    }
    case 'tax': {
      const pct = ceilF(mul(frac(p.cash), bp(s.config.tax.pctOfCashBp)));
      charge(s, i, null, Math.min(s.config.tax.flat, pct), 'tax', { kind: 'postRoll' });
      return;
    }
    case 'event':
      playCard(ctx, i, drawCard(ctx));
      return;
    case 'goToJail':
      sendToJail(s, i);
      endTurn(s);
      return;
    case 'fair':
      p.fairDiscountThisTurn = true;
      return;
    case 'start':
    case 'jail':
      return;
  }
}

/**
 * ROLL with the room's dice (D108). In «Затримка»: a double frees and moves; otherwise the stay grows, and after
 * the third failed roll the fine is due and the seat moves (spec §6). Three doubles send to «Затримка».
 */
export function roll(ctx: Ctx, by: SeatId, dice: readonly [Die, Die] | undefined): void {
  const { s } = ctx;
  needSeat(s, by);
  need(s.interrupts.length === 0, 'BLOCKED_BY_INTERRUPT');
  const t = s.turn;
  need(t !== null, 'WRONG_PHASE');
  need(t.seat === by, 'NOT_YOUR_TURN');
  need(s.cardChoice === null, 'WRONG_PHASE');
  need(t.phase === 'preRoll' || (t.phase === 'postRoll' && t.pendingExtraRoll), 'WRONG_PHASE');
  need(dice !== undefined, 'WRONG_PHASE');
  const [d1, d2] = dice;
  const p = seat(s, by);
  t.rollsThisTurn += 1;
  t.pendingExtraRoll = false;
  t.lastRoll = [d1, d2];
  emit(s, { type: 'DICE_ROLLED', payload: { seat: by, dice: [d1, d2] } });
  if (p.jail !== null) {
    if (d1 === d2) {
      p.jail = null;
      emit(s, { type: 'RELEASED', payload: { seat: by, how: 'double' } });
      move(ctx, by, d1 + d2);
    } else if (p.jail.turnsServed < s.config.jailMaxTurns - 1) {
      p.jail = { turnsServed: (p.jail.turnsServed + 1) as 1 | 2 };
      endTurn(s);
    } else {
      p.jail = null;
      emit(s, { type: 'RELEASED', payload: { seat: by, how: 'fine' } });
      t.phase = 'postRoll';
      const resume = { kind: 'move', steps: d1 + d2 } as const;
      if (charge(s, by, null, s.config.jailFine, 'jailFine', resume)) move(ctx, by, d1 + d2);
    }
    return;
  }
  if (d1 === d2) {
    p.doublesInTurn = (p.doublesInTurn + 1) as 0 | 1 | 2;
    if ((p.doublesInTurn as number) === 3) {
      sendToJail(s, by);
      endTurn(s);
      return;
    }
    t.pendingExtraRoll = true;
  }
  move(ctx, by, d1 + d2);
}

export function rollAction(ctx: Ctx, a: Of<'ROLL'>): void {
  roll(ctx, a.by, a.dice);
}

export function endTurnAction(ctx: Ctx, a: Of<'END_TURN'>): void {
  const t = needTurn(ctx.s, a.by, ['postRoll']);
  need(!t.pendingExtraRoll, 'WRONG_PHASE');
  endTurn(ctx.s);
}
