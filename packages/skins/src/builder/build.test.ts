import { randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { referencedAssets, SkinManifest } from '../manifest.ts';
import { readPack } from '../pack.ts';
import { packSprites } from './atlas.ts';
import { budgetReport, FIRST_FRAME_BUDGET_BYTES } from './budget.ts';
import { buildPack } from './build.ts';
import { integrityProblems, throwawayKeys } from './integrity.ts';

const UA = fileURLToPath(new URL('../../packs/ua/0.1.0', import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'skins-build-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const keys = throwawayKeys();

/** A copy of the UA pack, edited by `change`, with assets the edit left unreferenced removed. */
async function fixture(
  name: string,
  change: (m: Record<string, unknown>, assets: string) => Promise<void>,
): Promise<string> {
  const dir = join(tmp, 'packs', name);
  cpSync(UA, dir, { recursive: true });
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')) as Record<string, unknown>;
  await change(m, join(dir, 'assets'));
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m));
  const used = new Set(referencedAssets(SkinManifest.parse(m)));
  for (const f of readPack(dir).files) if (!used.has(f)) unlinkSync(join(dir, 'assets', f));
  return dir;
}

function readerFor(outDir: string): (p: string) => Uint8Array | null {
  return (p) => {
    try {
      return readFileSync(join(outDir, p));
    } catch {
      return null;
    }
  };
}

describe('skin build (#77 decisions 4–6)', () => {
  it('builds the UA pack with hashed files and a signature that verifies', async () => {
    const r = await buildPack(UA, join(tmp, 'dist-ua'), keys.privateKey);
    expect(r.budget.errors).toEqual([]);
    expect(SkinManifest.safeParse(r.manifest).success).toBe(true);
    const onDisk = JSON.parse(readFileSync(join(r.outDir, 'manifest.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(integrityProblems(onDisk, keys.publicKey, readerFor(r.outDir))).toEqual([]);
    const output = SkinManifest.parse(onDisk).output;
    expect(output?.assets['placeholder/placeholder.svg']?.file).toMatch(
      /^placeholder\/placeholder\.[0-9a-f]{10}\.svg$/,
    );
  });

  it('one changed byte in the manifest or a file breaks verification; another key does not verify', async () => {
    const r = await buildPack(UA, join(tmp, 'dist-tamper'), keys.privateKey);
    const text = readFileSync(join(r.outDir, 'manifest.json'), 'utf8');
    const tampered = JSON.parse(text.replace('Яблуневий хутір', 'Яблуневий хутiр')) as Record<
      string,
      unknown
    >;
    expect(integrityProblems(tampered, keys.publicKey, readerFor(r.outDir))).toContain(
      'manifest hash does not match its content',
    );
    const manifest = JSON.parse(text) as Record<string, unknown>;
    const output = SkinManifest.parse(manifest).output;
    const file = Object.keys(output?.files ?? {})[0] ?? '';
    const bytes = readFileSync(join(r.outDir, file));
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    writeFileSync(join(r.outDir, file), bytes);
    expect(integrityProblems(manifest, keys.publicKey, readerFor(r.outDir))).toEqual([
      `file ${file} does not match its hash`,
    ]);
    expect(integrityProblems(manifest, throwawayKeys().publicKey, () => null)).toContain(
      'signature does not verify with the public key',
    );
  });

  it('packs raster building art into a PixiJS spritesheet', async () => {
    const dir = await fixture('atlas', async (m, assets) => {
      const cells = m['cells'] as Record<string, Record<string, unknown>>;
      const cell = cells['1'] ?? {};
      for (const [id, w, h] of [
        ['buildings/a1.webp', 64, 48],
        ['buildings/a1-s.webp', 32, 32],
      ] as const) {
        mkdirSync(dirname(join(assets, id)), { recursive: true });
        const img = await sharp({
          create: {
            width: w,
            height: h,
            channels: 4,
            background: { r: 200, g: 10, b: 10, alpha: 1 },
          },
        })
          .webp()
          .toBuffer();
        writeFileSync(join(assets, id), img);
      }
      cell['asset'] = 'buildings/a1.webp';
      cell['silhouette'] = 'buildings/a1-s.webp';
    });
    const r = await buildPack(dir, join(tmp, 'dist-atlas'), keys.privateKey);
    const out = SkinManifest.parse(r.manifest).output;
    const a = out?.assets['buildings/a1.webp'];
    const s = out?.assets['buildings/a1-s.webp'];
    expect(a?.frame).toEqual({ x: 0, y: 0, w: 64, h: 48 });
    expect(s?.file).toBe(a?.file);
    expect(a?.file).toMatch(/^atlas\/buildings-0\.[0-9a-f]{10}\.webp$/);
    const sheet = JSON.parse(readFileSync(join(r.outDir, a?.sheet ?? ''), 'utf8')) as {
      frames: Record<string, { frame: unknown }>;
      meta: { image: string };
    };
    expect(sheet.frames['buildings/a1-s.webp']?.frame).toEqual(s?.frame);
    expect(`atlas/${sheet.meta.image}`).toBe(a?.file);
    const meta = await sharp(readFileSync(join(r.outDir, a?.file ?? ''))).metadata();
    expect([meta.width, meta.height]).toEqual([98, 48]);
  });

  it('fails a pack whose first frame is 5 MB + 1 byte', async () => {
    const dir = await fixture('heavy', async (m, assets) => {
      mkdirSync(join(assets, 'board'), { recursive: true });
      writeFileSync(join(assets, 'board/sea.webp'), randomBytes(FIRST_FRAME_BUDGET_BYTES + 1));
      m['firstFrame'] = ['board/sea.webp'];
      const cells = m['cells'] as Record<string, Record<string, unknown>>;
      (cells['0'] ?? {})['asset'] = 'board/sea.webp';
    });
    const r = await buildPack(dir, join(tmp, 'dist-heavy'), keys.privateKey);
    expect(r.budget.total).toBeGreaterThan(FIRST_FRAME_BUDGET_BYTES + 1);
    expect(r.budget.errors).toHaveLength(1);
    expect(r.budget.warnings.join()).toContain('board/sea.');
  });
});

describe('first-frame budget', () => {
  it('passes at the limit and fails one byte over, client bytes included', () => {
    expect(budgetReport(new Map([['a', FIRST_FRAME_BUDGET_BYTES - 10]]), 10).errors).toEqual([]);
    expect(budgetReport(new Map([['a', FIRST_FRAME_BUDGET_BYTES - 10]]), 11).errors).toHaveLength(
      1,
    );
  });
});

describe('packSprites', () => {
  it('keeps sprites inside the sheet without overlap and opens a new sheet when full', () => {
    const sprites = Array.from({ length: 40 }, (_, i) => ({
      id: `s${i}`,
      w: 100 + ((i * 37) % 300),
      h: 80 + ((i * 53) % 400),
    }));
    const sheets = packSprites(sprites, 1024);
    expect(sheets.length).toBeGreaterThan(1);
    expect(sheets.flatMap((s) => s.sprites)).toHaveLength(sprites.length);
    for (const sheet of sheets) {
      for (const a of sheet.sprites) {
        expect(a.x + a.w).toBeLessThanOrEqual(sheet.width);
        expect(a.y + a.h).toBeLessThanOrEqual(sheet.height);
        for (const b of sheet.sprites) {
          if (a === b) continue;
          const apart =
            a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
          expect(apart, `${a.id} ${b.id}`).toBe(true);
        }
      }
    }
    expect(() => packSprites([{ id: 'big', w: 3000, h: 10 }])).toThrow(/larger than an atlas/);
  });
});
