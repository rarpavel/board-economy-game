/**
 * Issue 84 decision 2: the texts of the «Україна» pack are the docs' texts. The test fails with the key when
 * texts-v1 §5 / §9.1 and the released manifest say different things, and when a UK card text leaves event-deck.md.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from '../manifest.ts';
import { applyTexts, deckMismatches, parseUkraineTexts, textDifferences } from './ukraine.ts';
import { readTexts } from '../../../../scripts/texts-doc.mjs';

const path = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url));
const textsMd = readTexts();
const deckMd = readFileSync(path('../../../../docs/product/event-deck.md'), 'utf8');
const versions = readdirSync(path('../../packs/ua')).sort((a, b) =>
  a.localeCompare(b, 'en', { numeric: true }),
);
const latest = versions.at(-1) ?? '';
const manifest = (): Record<string, unknown> =>
  JSON.parse(readFileSync(path(`../../packs/ua/${latest}/manifest.json`), 'utf8')) as Record<
    string,
    unknown
  >;

describe('texts of the «Україна» skin from the docs', () => {
  const texts = parseUkraineTexts(textsMd);

  it('reads every key of texts-v1 §5.2–5.6 and §9.1 in both locales', () => {
    // 32 cells × 2, 6 groups × 2, 3 stages, 6 roles × 2, 20 cards (title, text) + 5 × 2 options + 5 badges, 10 terms.
    expect(Object.keys(texts.uk)).toHaveLength(64 + 12 + 3 + 12 + 40 + 10 + 5 + 10);
    expect(Object.keys(texts.en).sort()).toEqual(Object.keys(texts.uk).sort());
    expect(texts.uk['cell.9']).toBe("Кав'ярня «Під брамою»");
    expect(texts.en['cell.9']).toBe('Gateway Café');
    expect(texts.uk['cell.1.short']).toBe('Хутір');
    expect(texts.en['role.logist.line']).toBe('Delivered on time!');
    expect(texts.uk['card.7.opt2']).toBe('Не зараз');
    expect(texts.en['card.8.badge']).toBe('Work Day');
    expect(texts.en['term.pass']).toBe('Clearance Slip');
  });

  it('UK card texts are event-deck «Текст» (D246)', () => {
    expect(deckMismatches(texts, deckMd)).toEqual([]);
    const changed = deckMd.replace('Ремонт пішов не за планом.', 'Ремонт пішов за планом.');
    expect(deckMismatches(texts, changed)).toEqual(['6']);
  });

  it(`the latest pack (${latest}) carries the docs' texts`, () => {
    expect(textDifferences(manifest(), texts)).toEqual([]);
  });

  it('a renamed cell in the docs fails with its key', () => {
    const renamed = parseUkraineTexts(
      textsMd.replace('| Цукрова лавка | Цукрова лавка |', '| Цукроварня | Цукроварня |'),
    );
    expect(textDifferences(manifest(), renamed)).toEqual([
      'uk cell.3: «Цукрова лавка» ≠ «Цукроварня»',
      'uk cell.3.short: «Цукрова лавка» ≠ «Цукроварня»',
    ]);
  });

  it('import writes the docs into a manifest that still passes the schema', () => {
    const m = manifest();
    const renamed = parseUkraineTexts(
      textsMd.replace('| `term.deck` | Чутки / Rumours |', '| `term.deck` | Плітки / Gossip |'),
    );
    applyTexts(m, renamed);
    expect(textDifferences(m, renamed)).toEqual([]);
    const parsed = SkinManifest.parse(m);
    expect(parsed.terms['term.deck']).toBe('Плітки');
    expect(parsed.locales['en']?.['term.deck']).toBe('Gossip');
  });

  it('fails loudly on a shape it does not know', () => {
    expect(() => parseUkraineTexts(textsMd.replace('### 5.3 Групи', '### 5.3б Групи'))).toThrow(
      /5\.3/,
    );
    expect(() => parseUkraineTexts(textsMd.replace('| 31 | F3 |', '| 32 | F3 |'))).toThrow(
      /out of order/,
    );
  });
});
