/**
 * Global events: from the personal deck and from the mini-deck every 6 rounds (engine-draft v9 §4.7; spec v9 §8;
 * Р4-К8, D8, D109, D110, D160, D233, D259).
 */
import type { Action } from '../types/actions.ts';
import type { CardId, GlobalCardId, SeatId } from '../types/config.ts';
import {
  bp,
  cardById,
  ceilF,
  charge,
  frac,
  live,
  mul,
  need,
  seat,
  type Ctx,
  type DraftState,
  bankPays,
  emit,
} from './core.ts';
import { startNextTurn } from './turn.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

/** `by` = the seat that drew it, null for the mini-deck (D109). */
export function applyGlobal(s: DraftState, c: CardId, by: SeatId | null): void {
  const id = c as GlobalCardId;
  s.globalsThisRound.push(id);
  const e = cardById(s, c).effect;
  if (e.type === 'globalInstant') {
    for (const j of live(s)) {
      if (e.op === 'eachReceives') bankPays(s, j, e.amount, 'globalReceive');
      else {
        const due = Math.min(e.cap, ceilF(mul(frac(seat(s, j).cash), bp(e.pctBp))));
        // A share of one's own cash never exceeds it: no debt is possible.
        charge(s, j, null, due, 'globalPay', { kind: 'postRoll' });
      }
    }
    return;
  }
  if (e.type !== 'globalLasting') throw new Error(`card ${c} is not a global event`);
  // D8: lasts until the end of the next round.
  s.globalEvent = { cardId: id, mod: { ...e.mod }, drawnBy: by, expiresAtEndOfRound: s.round + 1 };
}

/** D233, D259: the mini-deck reveal before the first turn of the round; `order` refills an empty draw pile. */
export function globalDraw(ctx: Ctx, a: Of<'SYS_GLOBAL_DRAW'>): void {
  const { s } = ctx;
  need(s.roundStart, 'WRONG_PHASE');
  const m = s.globalMiniDeck;
  if (m.drawPile.length === 0) {
    const order = (a.order ?? []).filter((c) => m.discard.includes(c));
    need(order.length === m.discard.length && order.length > 0, 'WRONG_PHASE');
    m.drawPile = order;
    m.discard = [];
  }
  const c = m.drawPile.shift() as CardId;
  m.discard.push(c);
  emit(s, { type: 'GLOBAL_DRAWN', payload: { card: c } });
  applyGlobal(s, c, null);
  s.roundStart = false;
  startNextTurn(s, -1);
}
