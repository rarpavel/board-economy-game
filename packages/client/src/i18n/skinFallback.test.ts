/**
 * Issue 84 decision 3: no skin-owned key lives in the client catalogue; before a room pack loads, `term.*` and
 * `card.*` come from the Ukrainian pack the client draws by default.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CARD_IDS, TERM_KEYS } from '@rollisle/skins';
import { describe, expect, it } from 'vitest';
import { DEV_SKIN_URL } from '../skin/loadSkin.ts';
import { en } from './en.ts';
import { createTranslator } from './i18n.ts';
import { FALLBACK_SKIN_TERMS, FALLBACK_SKIN_VERSION } from './skinFallback.ts';
import { uk } from './uk.ts';

describe('skin texts without a room pack', () => {
  it('the catalogues hold no term.*, cell.*, group.* or card.* key', () => {
    const skinOwned = /^(term|cell|group|card)\./;
    expect(Object.keys(uk).filter((k) => skinOwned.test(k))).toEqual([]);
    expect(Object.keys(en).filter((k) => skinOwned.test(k))).toEqual([]);
  });

  it('the fallback is the pack version the client draws by default', () => {
    expect(DEV_SKIN_URL).toBe(`/skins/ua/${FALLBACK_SKIN_VERSION}/`);
    const source = readFileSync(
      fileURLToPath(new URL('./skinFallback.ts', import.meta.url)),
      'utf8',
    );
    expect(source).toContain(`packs/ua/${FALLBACK_SKIN_VERSION}/manifest.json`);
  });

  it('every term and every card title and text resolves in both locales', () => {
    for (const locale of ['uk', 'en'] as const) {
      const missing = [
        ...TERM_KEYS,
        ...CARD_IDS.flatMap((id) => [`card.${id}.title`, `card.${id}.text`]),
      ].filter((k) => FALLBACK_SKIN_TERMS[locale][k] === undefined);
      expect(missing, locale).toEqual([]);
    }
  });

  it('the translator answers skin keys from the pack and fills plain placeholders', () => {
    expect(createTranslator('uk')('term.jail')).toBe('Карантин документів');
    expect(createTranslator('en')('term.pass')).toBe('Clearance Slip');
    expect(createTranslator('uk')('card.2.opt1', { amount: 25 })).toBe('Взяти 25');
    expect(createTranslator('uk')('card.11.opt1')).toBe('Додому: {cell}');
  });
});
