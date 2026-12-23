/**
 * Scenario audit r2 group 7 M-5: a purchase, a new level and an event card are spoken politely with the journal's own
 * line (and not written to the journal twice); other journal lines stay silent.
 */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { lineSay } from './announce.ts';

const ev = (type: string): WireEvent => ({ type, payload: {} }) as unknown as WireEvent;

describe('journal lines a screen reader hears (scenario r2 g7 M-5)', () => {
  it.each(['PROPERTY_BOUGHT', 'UPGRADE_BUILT', 'CARD_DRAWN', 'GLOBAL_DRAWN'])(
    '%s is spoken',
    (type) => {
      expect(lineSay(ev(type), 'Бот 1 купує «Цукрова лавка» за 60')).toEqual({
        level: 'polite',
        text: 'Бот 1 купує «Цукрова лавка» за 60',
        journal: null,
      });
    },
  );

  it('other lines and missing lines stay silent', () => {
    expect(lineSay(ev('ROUND_STARTED'), 'Раунд 2')).toBeNull();
    expect(lineSay(ev('MORTGAGED'), 'Бот 1 закладає')).toBeNull();
    expect(lineSay(ev('PROPERTY_BOUGHT'), null)).toBeNull();
  });
});
