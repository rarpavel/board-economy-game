// @vitest-environment jsdom
/**
 * Clarity check r1 (blind readers on fresh screens, and the menus check): «Чекай 3 ходи: 1 рівень за коло» next to
 * «Можна ще будувати», «(рівень 2 ×12)», «Межа ціни: 283», «Запас на старті: 7:00 (резерв 2:00 + банк часу 5:00)», and
 * «20 хв за годинником» next to «близько 50 хв» were read wrong or not at all.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { RuleCards } from '../onboarding/RuleCards.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const t = createTranslator('uk');

describe('clarity check copy', () => {
  it('the level wait is about the same property, so «Можна ще будувати» can stand next to it', () => {
    expect(t('hint.L07', { n: 3 })).toBe("На тому ж об'єкті новий рівень через 3 ходи");
  });

  it('the rent reason says what ×12 multiplies', () => {
    expect(t('ui.money.why.level', { level: 2, mult: 12 })).toBe('рівень 2: рента ×12 від бази');
  });

  it('the trade cap says what it limits', () => {
    expect(t('ui.trade.cap', { amount: '283', mult: '1,49' })).toBe(
      'Не більше 283 за цю власність (1,49 × ціни)',
    );
  });

  it('the room says «Запас» as one number and what it is for', () => {
    const line = t('ui.room.zapasStart', { total: '7:00' });
    expect(line).toBe('«Запас» на старті: 7:00. З нього йде час, коли думаєш над ходом довше 12 с');
    expect(line).not.toMatch(/резерв|банк/);
  });

  it('the «Мета» card says why the clock is shorter than the game', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <RuleCards limit={20} />
        </I18nProvider>,
      ),
    );
    expect(host.textContent).toContain('Партія йде 20 хв за годинником.');
    expect(host.textContent).toContain(t('ui.tempo.realNote'));
    act(() => root.unmount());
  });
});
