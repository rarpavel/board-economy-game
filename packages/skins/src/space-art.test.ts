/**
 * space/1.0.0 «Далека колонія» (З550): final clay art from the first version. Buildings keep the frame of the other
 * packs, so the diorama's anchor and scale work; pictures keep the sizes the board and the cards place them by.
 */
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { buildPack } from './builder/build.ts';
import { throwawayKeys } from './builder/integrity.ts';
import { referencedAssets, SkinManifest } from './manifest.ts';
import { readPack } from './pack.ts';

const DIR = fileURLToPath(new URL('../packs/space/1.0.0', import.meta.url));
const SPRITE = 384;
const tmp = mkdtempSync(join(tmpdir(), 'skins-space-art-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const manifest = SkinManifest.parse(readPack(DIR).manifest);
const buildings = referencedAssets(manifest).filter((id) => id.startsWith('buildings/'));
const file = (id: string): Buffer => readFileSync(join(DIR, 'assets', id));
const size = async (id: string): Promise<readonly [number, number]> => {
  const { width, height } = await sharp(file(id)).metadata();
  return [width, height];
};

describe('space/1.0.0 art', () => {
  it('has a sprite for every building, transparent around it and solid under it', async () => {
    expect(buildings).toHaveLength(32);
    for (const id of buildings) {
      expect(await size(id), id).toEqual([SPRITE, SPRITE]);
      const { data } = await sharp(file(id))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      const alpha = (x: number, y: number): number => data[(y * SPRITE + x) * 4 + 3] ?? 255;
      const last = SPRITE - 1;
      expect([alpha(0, 0), alpha(last, 0), alpha(0, last), alpha(last, last)], id).toEqual([
        0, 0, 0, 0,
      ]);
      if (id.endsWith('-tile.webp'))
        expect(alpha(SPRITE / 2, Math.round(SPRITE * 0.778)), id).toBe(255);
    }
  });

  it('has a light picture of its own for every card (16:9) and character (4:5)', async () => {
    const cards = Object.values(manifest.cards).map((c) => c.art);
    const portraits = Object.values(manifest.roles).map((r) => r.portrait);
    expect(new Set([...cards, ...portraits]).size).toBe(26);
    for (const id of cards) expect(await size(id), id).toEqual([800, 450]);
    for (const id of portraits) expect(await size(id), id).toEqual([384, 480]);
    for (const id of [...cards, ...portraits])
      expect(statSync(join(DIR, 'assets', id)).size, id).toBeLessThan(60_000);
  });

  it('keeps the frames of the centre and the ornament: the board places them by their shape', async () => {
    expect(await size(manifest.environment?.centre ?? '')).toEqual([520, 400]);
    expect(await size(manifest.environment?.ornament ?? '')).toEqual([240, 120]);
  });

  it('builds inside the first-frame budget', async () => {
    const r = await buildPack(DIR, join(tmp, 'dist'), throwawayKeys().privateKey);
    expect(r.budget.errors).toEqual([]);
    expect(r.budget.total).toBeLessThan(1024 * 1024);
    // A full pack build encodes the atlas sheets: slow next to the other packages' tests on CI.
  }, 30_000);
});
