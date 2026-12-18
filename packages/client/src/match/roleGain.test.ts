/**
 * D9: the role's share of a payment, for the «{role.name}: +{amount}» toast.
 */
import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import type { GameEvent } from '../events/eventQueue.ts';
import { createTranslator, formatAmount } from '../i18n/i18n.ts';
import { roleGain } from './roleGain.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const infra = config.board.flatMap((d, i) => (d.kind === 'infra' ? [i] : []));
const property = config.board.findIndex((d) => d.kind === 'property');

function state(role: string, payerAt: number, owned: readonly number[]): State {
  return {
    globalEvent: null,
    seats: [
      { seat: 0, role, position: 0 },
      { seat: 1, role: 'builder', position: payerAt },
    ],
    cells: config.board.map((_, index) => ({
      index,
      owner: owned.includes(index) ? 0 : null,
      level: 0,
      mortgage: null,
    })),
  } as unknown as State;
}
const money = (from: number | null, to: number | null, amount: number, cause: string): GameEvent =>
  ({ type: 'MONEY', payload: { from, to, amount, cause } }) as unknown as GameEvent;

describe('role gains', () => {
  it('traveler: the extra of the start bonus', () => {
    const traveler = config.roles.traveler;
    const extra = traveler.id === 'traveler' ? traveler.passStartExtra : 0;
    const e = money(null, 0, config.passStartBonus + extra, 'passStart');
    expect(roleGain(e, state('traveler', 0, []), config)).toEqual({
      seat: 0,
      role: 'traveler',
      amount: extra,
    });
    expect(roleGain(e, state('builder', 0, []), config)).toBeNull();
  });

  it('logist: +25% of the infrastructure rent, by the number of cells owned', () => {
    const [a = 0, b = 0] = infra;
    const one = config.infra.rentByCount[0] ?? 0;
    const two = config.infra.rentByCount[1] ?? 0;
    const paid = (base: number): number => Math.ceil((base * 12500) / 10000);
    expect(roleGain(money(1, 0, paid(one), 'rent'), state('logist', a, [a]), config)?.amount).toBe(
      paid(one) - one,
    );
    expect(
      roleGain(money(1, 0, paid(two), 'rent'), state('logist', b, [a, b]), config)?.amount,
    ).toBe(paid(two) - two);
  });

  it('logist: nothing for a property rent, a part payment or another role', () => {
    const [a = 0] = infra;
    const one = Math.ceil(((config.infra.rentByCount[0] ?? 0) * 12500) / 10000);
    expect(
      roleGain(money(1, 0, 16, 'rent'), state('logist', property, [property]), config),
    ).toBeNull();
    expect(roleGain(money(1, 0, one - 1, 'rent'), state('logist', a, [a]), config)).toBeNull();
    expect(roleGain(money(1, 0, one, 'rent'), state('builder', a, [a]), config)).toBeNull();
  });

  it('financier: what the bigger mortgage adds', () => {
    const e = { type: 'MORTGAGED', payload: { seat: 0, cell: property } } as unknown as GameEvent;
    const d = config.board[property];
    const nominal = d?.kind === 'property' ? (config.groups[d.group]?.price ?? 0) : 0;
    expect(roleGain(e, state('financier', 0, [property]), config)?.amount).toBe(
      Math.floor((nominal * 6000) / 10000) - Math.floor((nominal * 5000) / 10000),
    );
    expect(roleGain(e, state('logist', 0, [property]), config)).toBeNull();
  });

  it('the toast names the role: «Логіст: +N»', () => {
    const t = createTranslator('uk');
    expect(
      t('ui.role.gain', { 'role.name': t('role.logist.name'), amount: formatAmount('uk', 12) }),
    ).toBe('Логіст: +12');
    expect(
      createTranslator('en')('ui.role.gain', { 'role.name': 'Logistician', amount: '12' }),
    ).toBe('Logistician: +12');
  });
});
