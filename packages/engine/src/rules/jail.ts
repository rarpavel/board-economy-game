/** «Затримка» before the roll: pay the fine or use the pass (engine-draft v9 §4.2; spec v9 §6; D238). */
import type { Action } from '../types/actions.ts';
import { emit, need, pay, seat, type Ctx } from './core.ts';
import { passCardId } from './debt.ts';
import { needTurn } from './seat-guards.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

export function jailPay(ctx: Ctx, a: Of<'JAIL_PAY'>): void {
  const { s } = ctx;
  needTurn(s, a.by, ['preRoll']);
  const p = seat(s, a.by);
  need(p.jail !== null, 'WRONG_PHASE');
  need(p.cash >= s.config.jailFine, 'INSUFFICIENT_CASH');
  pay(s, a.by, null, s.config.jailFine, 'jailFine');
  p.jail = null;
  emit(s, { type: 'RELEASED', payload: { seat: a.by, how: 'pay' } });
}

/** The pass goes back to the discard (edge #24). */
export function jailUsePass(ctx: Ctx, a: Of<'JAIL_USE_PASS'>): void {
  const { s } = ctx;
  needTurn(s, a.by, ['preRoll']);
  const p = seat(s, a.by);
  need(p.jail !== null && p.jailPasses === 1, 'WRONG_PHASE');
  p.jailPasses = 0;
  p.jail = null;
  s.deck.discard.push(passCardId(s));
  emit(s, { type: 'RELEASED', payload: { seat: a.by, how: 'pass' } });
}
