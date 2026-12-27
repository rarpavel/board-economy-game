/** Clarity audit r1 M6, M7, M8, M9, L4: the words readers misread. */
import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import type { HintMessage } from '@rollisle/protocol';
import type { Config } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { hintView } from './hintText.ts';

const uk = createTranslator('uk');
const en = createTranslator('en');
const config = createRulesetConfig(40, 4) as unknown as Config;

describe('clarity copy', () => {
  it('M6: the gap reads as a gap to the leader, not a debt', () => {
    expect(uk('ui.hud.place', { place: 3, amount: '280' })).toBe('3-тє · лідер +280');
    expect(en('ui.hud.place', { place: 3, amount: '280' })).toBe('3rd · leader +280');
  });

  it('M7: the L04 button names the cell it asks for', () => {
    const v = hintView(
      {
        type: 'hint',
        concept: 'L04',
        params: { button: { kind: 'cash', target: 1, cell: 3, amount: 84 } },
      } as HintMessage,
      config,
      'uk',
      uk,
      (s) => `Бот ${s}`,
      (c) => (c === 3 ? 'Дубова артіль' : String(c)),
    );
    const button = v?.button ?? null;
    expect(button).not.toBeNull();
    if (button === null) return;
    expect(uk(button.key, button.values)).toBe('Бот 1: запропонувати 84 за «Дубова артіль»');
  });

  it('M8: the card queue says what it counts', () => {
    expect(uk('ui.cardQueue.pos', { n: 2, total: 2 })).toBe('2 / 2');
    expect(uk('ui.cardQueue.a11y', { n: 2, total: 2 })).toBe('Картка 2 з 2');
    expect(uk('ui.cardQueue.nextNamed', { card: 'Нові тарифи' })).toBe(
      'Наступна картка: Нові тарифи',
    );
  });

  it('M9: the last round says who wins without «капітал»', () => {
    expect(uk('hint.L15')).not.toContain('капітал');
  });

  it('L4: an unowned cell is not «Free»', () => {
    expect(en('ui.buy.statusInfra')).toBe('Unowned');
  });
});
