/**
 * fantasy/1.0.0 «Мерехтливий острів» (З541): a full third skin. Its texts are the ones of docs/product/fantasy-skin.md
 * (same tables as neutral-skin.md, its terms in §7), every picture is its own, and it fits the first-frame budget.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { buildPack } from './builder/build.ts';
import { throwawayKeys } from './builder/integrity.ts';
import { referencedAssets, SkinManifest } from './manifest.ts';
import { readPack } from './pack.ts';
import { parseIslandTexts } from './texts/island.ts';
import { textDifferences } from './texts/ukraine.ts';
import { readTexts } from '../../../scripts/texts-doc.mjs';

const DIR = fileURLToPath(new URL('../packs/fantasy/1.0.0', import.meta.url));
const doc = (name: string): string =>
  readFileSync(new URL(`../../../docs/product/${name}`, import.meta.url), 'utf8');
const raw = readPack(DIR).manifest as Record<string, unknown>;
const manifest = SkinManifest.parse(raw);
const tmp = mkdtempSync(join(tmpdir(), 'skins-fantasy-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('fantasy/1.0.0', () => {
  it('says what docs/product/fantasy-skin.md says, in both languages', () => {
    const md = doc('fantasy-skin.md');
    const texts = parseIslandTexts(md, readTexts());
    // The parser takes the terms of the island skin from texts-v1; this skin lists its own in §7.
    const terms = [...md.matchAll(/^\| `(term\.\w+)`\s*\| (.+?) \/ (.+?)\s*\|$/gm)];
    expect(terms).toHaveLength(10);
    const uk = { ...texts.uk };
    const en = { ...texts.en };
    for (const [, key = '', ukText = '', enText = ''] of terms) {
      expect(uk).toHaveProperty([key]);
      uk[key] = ukText;
      en[key] = enText;
    }
    expect(textDifferences(raw, { uk, en })).toEqual([]);
  });

  it('is a release pack without placeholder pictures and with a dated check of every name', () => {
    expect(manifest.draft).toBe(false);
    expect(manifest.artDraft).toBeUndefined();
    expect(referencedAssets(manifest).filter((a) => a.startsWith('placeholder/'))).toEqual([]);
    for (const cell of Object.values(manifest.cells))
      expect(cell.nameCheck.date).toBe('2026-12-28');
  });

  it('brings its own corner, event and tax signs (З540)', () => {
    const sign = (n: number): string | undefined => manifest.cells[String(n)]?.asset;
    expect([0, 8, 16, 24, 2, 6].map(sign)).toEqual([
      'pieces/start.webp',
      'pieces/delay.webp',
      'pieces/fair.webp',
      'pieces/sent.webp',
      'pieces/event.webp',
      'pieces/tax.webp',
    ]);
  });

  it('builds inside the first-frame budget', async () => {
    const r = await buildPack(DIR, join(tmp, 'dist'), throwawayKeys().privateKey);
    expect(r.budget.errors).toEqual([]);
    expect(r.budget.total).toBeLessThan(1024 * 1024);
  }, 30_000);
});
