import { describe, expect, it } from 'vitest';
import { startZapasMs } from './roomSettings.ts';
import { zapasText } from '../match/zapas.ts';
import { createTranslator } from '../i18n/i18n.ts';

const t = (
  _l: 'uk',
  key: Parameters<ReturnType<typeof createTranslator>>[0],
  v?: Record<string, string>,
): string => createTranslator('uk')(key, v);

// Scenario audit r1, group 3 M3: the room said «Особистий резерв 120 с», the match «запас 7:00» for the same thing.
describe('room shows the «Запас» the match starts with', () => {
  it('40 min, 4 seats, reserve 120 s: 2:00 + 5:00 = 7:00, as in the match', () => {
    const z = startZapasMs(
      { limitMin: 40, reserveSec: 120, calmPace: false, learningPace: false },
      4,
    );
    expect(zapasText(z.reserveMs + z.bankMs)).toBe('7:00');
    expect(zapasText(z.bankMs)).toBe('5:00');
  });

  it('a slow tempo doubles the bank, not the reserve (server matchSetup)', () => {
    const z = startZapasMs(
      { limitMin: 40, reserveSec: 120, calmPace: true, learningPace: false },
      4,
    );
    expect(z).toEqual({ reserveMs: 120_000, bankMs: 600_000 });
  });

  it('the setting is named as a part of «Запас»', () => {
    expect(t('uk', 'ui.room.reserve')).toContain('Запас');
    expect(t('uk', 'ui.room.zapasTotal', { total: '7:00', reserve: '2:00', bank: '5:00' })).toBe(
      '«Запас» на старті: 7:00 (резерв 2:00 + банк часу 5:00)',
    );
  });
});
