/**
 * Issue 117 decision 1: the texts of the «Острів Rollisle» pack are the docs' texts (neutral-skin.md v1.2 §3–§6 and
 * texts-v1 §9.1). The test fails with the key when the docs and the released manifest say different things.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from '../manifest.ts';
import { parseIslandTexts } from './island.ts';
import { applyTexts, textDifferences } from './ukraine.ts';
import { readTexts } from '../../../../scripts/texts-doc.mjs';

const path = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url));
const neutralMd = readFileSync(path('../../../../docs/product/neutral-skin.md'), 'utf8');
const textsMd = readTexts();
const versions = readdirSync(path('../../packs/island')).sort((a, b) =>
  a.localeCompare(b, 'en', { numeric: true }),
);
const latest = versions.at(-1) ?? '';
const manifest = (): Record<string, unknown> =>
  JSON.parse(readFileSync(path(`../../packs/island/${latest}/manifest.json`), 'utf8')) as Record<
    string,
    unknown
  >;

describe('texts of the «Острів Rollisle» skin from the docs', () => {
  const texts = parseIslandTexts(neutralMd, textsMd);

  it('reads every key of neutral-skin §3–§6 and texts-v1 §9.1 in both locales', () => {
    // 32 cells × 3, 6 groups × 2, 3 stages, 6 roles × 2, 20 cards (title, text) + 5 × 2 options + 5 badges, 10 terms.
    expect(Object.keys(texts.uk)).toHaveLength(96 + 12 + 3 + 12 + 40 + 10 + 5 + 10);
    expect(Object.keys(texts.en).sort()).toEqual(Object.keys(texts.uk).sort());
    expect(texts.uk['cell.14']).toBe('Склодувня');
    expect(texts.en['cell.14']).toBe('Glassblowers');
    expect(texts.en['role.negotiator.character']).toBe('Niko the Harbour Pilot');
    expect(texts.uk['stage.3']).toBe('Перлина острова');
    expect(texts.uk['card.8.badge']).toBe('Допомога');
    expect(texts.en['term.jail']).toBe('Becalmed');
  });

  it(`the latest pack (${latest}) carries the docs' texts`, () => {
    expect(textDifferences(manifest(), texts)).toEqual([]);
  });

  it('a renamed cell in the docs fails with its key (Glassworks is the old name)', () => {
    const renamed = parseIslandTexts(
      neutralMd.replace('| Glassblowers | Glassblowers |', '| Glassworks | Glassworks |'),
      textsMd,
    );
    expect(textDifferences(manifest(), renamed)).toEqual([
      'en cell.14: «Glassblowers» ≠ «Glassworks»',
      'en cell.14.short: «Glassblowers» ≠ «Glassworks»',
    ]);
  });

  it('import writes the docs into a manifest that still passes the schema', () => {
    const m = manifest();
    const renamed = parseIslandTexts(
      neutralMd.replace('| Пасіка | Пасіка |', '| Вулики | Вулики |'),
      textsMd,
    );
    applyTexts(m, renamed);
    expect(textDifferences(m, renamed)).toEqual([]);
    expect(SkinManifest.parse(m).cells['9']?.name).toBe('Вулики');
  });

  it('fails loudly on a shape it does not know', () => {
    expect(() =>
      parseIslandTexts(neutralMd.replace('| 31 | F3 |', '| 32 | F3 |'), textsMd),
    ).toThrow(/out of order/);
    expect(() =>
      parseIslandTexts(neutralMd.replace('**Стадії покращень**', '**Стадії**'), textsMd),
    ).toThrow(/stage/);
  });
});
