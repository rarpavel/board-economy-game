/**
 * The island pack with rendered building art (island/0.3.0, style «Blender: глина», issue 210): every building is a
 * square WebP sprite framed like the 260 px vector art of 0.2.0, so the diorama's anchor and BUILDING_WIDTH scale
 * keep working; the build packs them into atlases inside the first-frame budget.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { referencedAssets, SkinManifest } from './manifest.ts';
import { readPack } from './pack.ts';
import { ATLAS_MAX } from './builder/atlas.ts';
import { buildPack } from './builder/build.ts';
import { throwawayKeys } from './builder/integrity.ts';

const V1 = fileURLToPath(new URL('../packs/island/0.2.0', import.meta.url));
const V2 = fileURLToPath(new URL('../packs/island/0.3.0', import.meta.url));
const SPRITE = 384;
const tmp = mkdtempSync(join(tmpdir(), 'skins-island-art-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const manifest = SkinManifest.parse(readPack(V2).manifest);
const buildings = referencedAssets(manifest).filter((id) => id.startsWith('buildings/'));

describe('island/0.3.0 building art', () => {
  it('replaces every vector building of 0.2.0 with a WebP of the same name and changes nothing else', () => {
    const before = readPack(V1).manifest as Record<string, unknown>;
    const swapped = JSON.parse(
      JSON.stringify(before).replaceAll(/(buildings\/[a-z0-9-]+)\.svg/g, '$1.webp'),
    ) as Record<string, unknown>;
    const after = readPack(V2).manifest as Record<string, unknown>;
    expect({ ...after, version: '', legal: null }).toEqual({
      ...swapped,
      version: '',
      legal: null,
    });
    expect(after['version']).toBe('0.3.0');
    expect(buildings.length).toBe(32);
    expect(buildings.every((id) => id.endsWith('.webp'))).toBe(true);
  });

  it('every sprite is 384 × 384 with transparency around the building', async () => {
    for (const id of buildings) {
      const img = sharp(readFileSync(join(V2, 'assets', id)));
      const meta = await img.metadata();
      expect([meta.width, meta.height, meta.hasAlpha], id).toEqual([SPRITE, SPRITE, true]);
      const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const alpha = (x: number, y: number): number => data[(y * info.width + x) * 4 + 3] ?? 255;
      // Corners are empty; the cell centre (50%, 77.8% as in the 260 px vector frame) is covered.
      expect(
        [alpha(0, 0), alpha(SPRITE - 1, 0), alpha(0, SPRITE - 1), alpha(SPRITE - 1, SPRITE - 1)],
        id,
      ).toEqual([0, 0, 0, 0]);
      if (id.endsWith('-tile.webp'))
        expect(alpha(SPRITE / 2, Math.round(SPRITE * 0.778)), id).toBe(255);
    }
  });

  it('builds into at most two atlas sheets inside the first-frame budget', async () => {
    const r = await buildPack(V2, join(tmp, 'dist'), throwawayKeys().privateKey);
    const out = SkinManifest.parse(r.manifest).output;
    const sheets = new Set(buildings.map((id) => out?.assets[id]?.sheet));
    expect(sheets.has(undefined)).toBe(false);
    expect(sheets.size).toBeLessThanOrEqual(2);
    for (const id of buildings) {
      const f = out?.assets[id]?.frame;
      expect([f?.w, f?.h], id).toEqual([SPRITE, SPRITE]);
      expect((f?.x ?? ATLAS_MAX) + SPRITE, id).toBeLessThanOrEqual(ATLAS_MAX);
    }
    expect(r.budget.errors).toEqual([]);
    // Room for the client bundle (#79 measures about 1 MB) and later card and role art.
    expect(r.budget.total).toBeLessThan(1024 * 1024);
    // A full pack build encodes the WebP atlas sheets: 1.6 s alone, 5.75 s on CI next to the other packages' tests
    // (`pnpm -r test` runs them at once), past Vitest's 5 s default.
  }, 30_000);
});
