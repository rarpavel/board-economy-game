/**
 * SYS_TIMEOUT: the default action of every timed scope (engine-draft v9 §3, §5; D113, D238, D249, D259).
 */
import type { Action } from '../types/actions.ts';
import { pushAuction } from './auction.ts';
import { timeoutCard } from './cards.ts';
import { cell, emit, need, nominal, pay, seat, type Ctx } from './core.ts';
import { timeoutDebt } from './debt.ts';
import { endTurn, roll } from './turn.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

export function sysTimeout(ctx: Ctx, a: Of<'SYS_TIMEOUT'>): void {
  const { s } = ctx;
  need(s.status === 'playing' && !s.roundStart, 'WRONG_PHASE');
  if (a.scope === 'debt') {
    timeoutDebt(ctx);
    return;
  }
  const t = s.turn;
  need(t !== null && s.interrupts.length === 0, 'BLOCKED_BY_INTERRUPT');
  need(a.turnId === t.turnId, 'WRONG_PHASE');
  if (a.scope === 'cardChoice') {
    timeoutCard(ctx);
    return;
  }
  need(s.cardChoice === null, 'WRONG_PHASE');
  const i = t.seat;
  if (a.scope === 'awaitBuy') {
    need(t.phase === 'awaitBuy', 'WRONG_PHASE');
    // D249: a free property is bought at nominal when the cash covers it, otherwise it goes to auction.
    const c = seat(s, i).position;
    t.phase = 'postRoll';
    if (seat(s, i).cash >= nominal(s, c)) {
      const price = nominal(s, c);
      pay(s, i, null, price, 'purchase');
      cell(s, c).owner = i;
      emit(s, { type: 'PROPERTY_BOUGHT', payload: { seat: i, cell: c, price } });
    } else pushAuction(s, c, 'timeout');
    return;
  }
  need(a.scope === 'turnStep' || a.scope === 'jailDecision', 'WRONG_PHASE');
  if (t.phase === 'preRoll' || (t.phase === 'postRoll' && t.pendingExtraRoll)) {
    roll(ctx, i, a.dice);
    return;
  }
  need(t.phase === 'postRoll', 'WRONG_PHASE');
  endTurn(s);
}
