/**
 * texts-v1 §9.1 and §5.6: the deck's title, text and options belong to the skin, so a room on the island pack shows
 * the island's cards in both locales, and a cell in a card option reads by its pack name.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from '@rollisle/skins';
import { createTranslator } from '../i18n/i18n.ts';
import { cardKey, cellName, effectText } from '../match/CardPanel.tsx';
import { skinTerms, withSkinTerms } from './terms.ts';

function pack(id: string): SkinManifest {
  const url = new URL(`../../../skins/packs/${id}/1.0.0/manifest.json`, import.meta.url);
  return SkinManifest.parse(JSON.parse(readFileSync(fileURLToPath(url), 'utf8')));
}
const island = pack('island');
const ua = pack('ua');

describe('card texts from the pack', () => {
  it('UK: title, text and options are the island`s', () => {
    const t = withSkinTerms(createTranslator('uk'), skinTerms(island, 'uk'));
    expect(t(cardKey('1', 'title'))).toBe('Улов дня');
    expect(t(cardKey('1', 'text'))).toBe('Рибний ринок забрав увесь твій улов.');
    expect(t(cardKey('5', 'opt1'), { amount: '40' })).toBe('Заплатити буксиру 40');
    expect(t(cardKey('14', 'opt1'), { 'term.pass': t('term.pass') })).toBe(
      'Зберегти: Попутний вітер',
    );
  });

  it('EN comes from the pack`s translation', () => {
    const t = withSkinTerms(createTranslator('en'), skinTerms(island, 'en'));
    expect(t(cardKey('1', 'title'))).toBe('Catch of the Day');
    expect(t(cardKey('2', 'opt1'), { amount: '25' })).toBe(
      island.locales.en?.['card.2.opt1']?.replace('{amount}', '25'),
    );
  });

  it('the Ukrainian pack gives what the catalogue held', () => {
    const base = createTranslator('uk');
    const t = withSkinTerms(base, skinTerms(ua, 'uk'));
    for (const id of Object.keys(ua.cards)) {
      expect(t(cardKey(id, 'title'))).toBe(ua.cards[id]?.title);
    }
    expect(t(cardKey('2', 'opt1'), { amount: '25' })).toBe('Взяти 25');
  });

  it('a value the caller left out stays a placeholder, UI keys stay with the catalogue', () => {
    const base = createTranslator('uk');
    const t = withSkinTerms(base, skinTerms(island, 'uk'));
    expect(t(cardKey('11', 'opt1'))).toBe('Додому: {cell}');
    expect(t('ui.card.choose')).toBe(base('ui.card.choose'));
  });
});

describe('cell names in card lines', () => {
  const t = withSkinTerms(createTranslator('uk'), skinTerms(island, 'uk'));

  it('reads the pack name, in the viewer`s locale', () => {
    expect(cellName(t, 9, island, 'uk')).toBe(island.cells['9']?.name);
    expect(cellName(t, 9, island, 'en')).toBe(island.locales.en?.['cell.9']);
    expect(effectText(t, 'uk', { key: 'ui.card.moveTo', cell: 9 }, island)).toContain(
      island.cells['9']?.name,
    );
  });

  it('without a pack: the start`s term or the number', () => {
    expect(cellName(t, 0)).toBe('Причал');
    expect(cellName(t, 9)).toBe('9');
  });
});
