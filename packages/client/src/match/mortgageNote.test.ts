/** Clarity audit r1 M2: «Заставити · +150» acted in one tap without saying that rent goes to 0 and redeem costs more. */
import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { mortgageValue, redeemAfterMortgage } from './manage.ts';
import { nominalOf } from './trade.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const stateWith = (role: string | null): State =>
  ({ seats: [{ seat: 0, cash: 500, role }], cells: [] }) as unknown as State;
const cell = config.board.findIndex((_, i) => nominalOf(config, i) === 190);

describe('mortgage says its cost before the tap', () => {
  it('a 190 property: 95 now, 114 to redeem (glossary row 6)', () => {
    expect(cell).toBeGreaterThan(0);
    expect(redeemAfterMortgage(stateWith(null), config, 0, cell)).toBe(114);
  });

  it('the Financier pays no redeem fee', () => {
    const s = stateWith('financier');
    expect(redeemAfterMortgage(s, config, 0, cell)).toBe(mortgageValue(s, config, 0, cell));
  });

  it('copy names both consequences', () => {
    expect(createTranslator('uk')('ui.property.mortgageNote', { amount: '114' })).toBe(
      'рента 0, викуп 114',
    );
  });
});
