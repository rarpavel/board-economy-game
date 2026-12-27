/**
 * Scenario audit r3 group 7 M-6: the player's own event card is spoken with what it does after its journal line; a
 * card whose text is its title, or an unknown card, adds nothing.
 */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { drawnCardText } from '../match/CardPanel.tsx';
import { lineSay } from './announce.ts';

const t = createTranslator('uk');
const ev = { type: 'CARD_DRAWN', payload: { seat: 0, card: '1' } } as unknown as WireEvent;

describe('own event card says what it does (scenario r3 g7 M-6)', () => {
  it('the text follows the line', () => {
    const text = drawnCardText(t, '1');
    expect(text).not.toBeNull();
    expect(lineSay(ev, '1: Путівник', text)?.text).toBe(`1: Путівник. ${text}`);
  });

  it('no text, no addition', () => {
    expect(drawnCardText(t, 'nope')).toBeNull();
    expect(lineSay(ev, '1: Путівник', null)?.text).toBe('1: Путівник');
  });
});
