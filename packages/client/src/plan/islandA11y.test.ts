/**
 * #117 acceptance: the texts-v1 §7 examples for the island skin come out of the «План» names with that pack, and the
 * pack's terms reach UI strings (skin/terms.ts).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from '@rollisle/engine';
import { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { createTranslator, type Locale } from '../i18n/i18n.ts';
import { skinTerms, withSkinTerms } from '../skin/terms.ts';
import { fieldLabels } from './planModel.ts';

const island = SkinManifest.parse(
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL('../../../skins/packs/island/0.2.0/manifest.json', import.meta.url)),
      'utf8',
    ),
  ),
);
const config = createRulesetConfig(40, 4) as unknown as Config;
const state = {
  status: 'playing',
  seats: [],
  cells: config.board.map((_, index) => ({ index, owner: null, level: 0, mortgage: null })),
  globalEvent: null,
} as unknown as State;

function labels(locale: Locale): string[] {
  const t = withSkinTerms(createTranslator(locale), skinTerms(island, locale));
  return fieldLabels(state, config, null, { t, locale, skin: island });
}

describe('island cell names (texts-v1 §7)', () => {
  it('UK', () => {
    const c = labels('uk');
    expect(c[14]).toBe('14. Склодувня, група Ремісничий квартал, вільно');
    expect(c[2]).toBe('2. Пляшка з запискою, картка події');
    expect(c[16]).toBe('16. Лісопилка, рівень зі знижкою');
    expect(c[24]).toBe('24. Зворотна течія, відправка: Штиль');
    expect(c[0]).toMatch(/^0\. Причал, старт, \+\d+ за прохід$/);
  });

  it('EN', () => {
    const c = labels('en');
    expect(c[14]).toBe('14. Glassblowers, Craft Quarter set, unowned');
    expect(c[2]).toBe('2. Message in a Bottle, event card');
    expect(c[16]).toBe('16. Sawmill, discounted level');
    expect(c[24]).toBe('24. Riptide, sends you to: Becalmed');
  });
});

describe('skin terms in UI strings (texts-v1 §9.1)', () => {
  it('answers term.* from the pack and leaves other keys to the catalogue', () => {
    const base = createTranslator('uk');
    const t = withSkinTerms(base, skinTerms(island, 'uk'));
    expect(t('term.jail')).toBe('Штиль');
    expect(t('term.pass')).toBe('Попутний вітер');
    expect(t('ui.plan.you')).toBe(base('ui.plan.you'));
    expect(withSkinTerms(base, skinTerms(null, 'uk'))('term.jail')).toBe('Карантин документів');
  });
});
