/** The texts of the «Далека колонія» pack are its document's (docs/product/space-skin.md §3–§7), as for the island. */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseSkinDoc } from './island.ts';
import { textDifferences } from './ukraine.ts';

const path = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url));
const md = readFileSync(path('../../../../docs/product/space-skin.md'), 'utf8');
const latest =
  readdirSync(path('../../packs/space'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .at(-1) ?? '';

describe('texts of the «Далека колонія» skin from its document', () => {
  const texts = parseSkinDoc(md);

  it('gives the same keys as the other skins, in both locales', () => {
    // 32 cells × 3, 6 groups × 2, 3 stages, 6 roles × 2, 20 cards (title, text) + 5 × 2 options + 5 badges, 10 terms.
    expect(Object.keys(texts.uk)).toHaveLength(96 + 12 + 3 + 12 + 40 + 10 + 5 + 10);
    expect(Object.keys(texts.en).sort()).toEqual(Object.keys(texts.uk).sort());
    expect(texts.uk['term.jail']).toBe('Магнітна буря');
    expect(texts.en['stage.3']).toBe('Colony Gem');
  });

  it(`the latest pack (${latest}) carries the document's texts`, () => {
    const manifest = JSON.parse(
      readFileSync(path(`../../packs/space/${latest}/manifest.json`), 'utf8'),
    ) as Record<string, unknown>;
    expect(textDifferences(manifest, texts)).toEqual([]);
  });

  it('short names, badges and the names of the corners fit their places', () => {
    for (const side of [texts.uk, texts.en]) {
      for (const [key, value] of Object.entries(side))
        if (/\.(short|badge)$/.test(key))
          expect(value.length, `${key} «${value}»`).toBeLessThanOrEqual(14);
      expect(side['term.start']).toBe(side['cell.0']);
      expect(side['term.jail']).toBe(side['cell.8']);
      expect(side['term.fair']).toBe(side['cell.16']);
      expect(side['term.goToJail']).toBe(side['cell.24']);
      expect(side['term.pass']).toBe(side['card.14.title']);
    }
  });
});
