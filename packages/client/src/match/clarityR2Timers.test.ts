/**
 * Clarity audit r2 match M6, M9: «Карантин» says what paying and the last try bring, and the last card of the queue
 * says its button goes back to the first.
 */
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';

const uk = createTranslator('uk');
const en = createTranslator('en');

describe('clarity audit r2 match: «Карантин» and the card queue say what comes next', () => {
  it('M6: «Карантин» names what paying does and what the last try brings', () => {
    expect(uk('ui.jail.how', { max: '3', 'rules.jailFine': '40' })).toBe(
      'Сплатиш: кидаєш одразу. Після 3-ї спроби: штраф 40 і рух',
    );
    expect(en('ui.jail.how', { max: '3', 'rules.jailFine': '40' })).toBe(
      'Pay and you roll at once. After try 3: 40 fine and move',
    );
  });

  it('M9: the last card of the queue goes back to the first', () => {
    expect(uk('ui.cardQueue.backNamed', { card: 'Базарний день' })).toBe(
      'Це остання. Назад до першої: Базарний день',
    );
  });
});
