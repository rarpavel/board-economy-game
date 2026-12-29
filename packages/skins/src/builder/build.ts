/**
 * `pnpm --filter @rollisle/skins build` (#77 decisions 4–6): validates a source pack, packs raster building art
 * into atlases, writes hashed files to `dist/<skinId>/<version>/`, records their SHA-256 in the manifest, signs
 * it and measures the first-frame budget.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import type { KeyObject } from 'node:crypto';
import sharp from 'sharp';
import { assetProblems, manifestErrors, SkinManifest } from '../manifest.ts';
import { readPack } from '../pack.ts';
import { packSprites, spritesheetJson, type Sprite } from './atlas.ts';
import { budgetReport, transferSize, type BudgetReport } from './budget.ts';
import { manifestDigest, sha256Hex, signDigest } from './integrity.ts';

/** Raster art under this prefix goes into atlases; everything else is copied as one file per asset. */
export const ATLAS_PREFIX = 'buildings/';
/**
 * The hub's pictures (З963) keep their names: the client asks for them before it has the manifest that would tell a
 * hashed one. A published version never changes, so the name is as good for the cache as a hash.
 */
export const HUB_PREFIX = 'hub/';
const WEBP_QUALITY = 85;

export interface BuildResult {
  readonly outDir: string;
  readonly manifest: Record<string, unknown>;
  readonly budget: BudgetReport;
}

function hashedName(path: string, bytes: Uint8Array): string {
  const ext = posix.extname(path);
  return `${path.slice(0, -ext.length)}.${sha256Hex(bytes).slice(0, 10)}${ext}`;
}

export async function buildPack(
  packDir: string,
  distRoot: string,
  signingKey: KeyObject,
  clientBytes = 0,
): Promise<BuildResult> {
  const pack = readPack(packDir);
  const errors = manifestErrors(pack.manifest);
  if (errors.length > 0) throw new Error(`${packDir}: invalid manifest\n${errors.join('\n')}`);
  const source = pack.manifest as Record<string, unknown>;
  if ('output' in source || 'integrity' in source)
    throw new Error(
      `${packDir}: output and integrity are written by the build, not the source pack`,
    );
  const manifest = SkinManifest.parse(source);
  const problems = assetProblems(manifest, pack.files);
  if (problems.length > 0) throw new Error(`${packDir}: assets\n${problems.join('\n')}`);

  const outDir = join(distRoot, manifest.id, manifest.version);
  rmSync(outDir, { recursive: true, force: true });
  const files = new Map<string, Uint8Array>();
  const place: Record<
    string,
    { file: string; sheet?: string; frame?: { x: number; y: number; w: number; h: number } }
  > = {};

  const read = (id: string): Buffer => readFileSync(join(packDir, 'assets', id));
  const atlasIds = pack.files.filter((f) => f.startsWith(ATLAS_PREFIX) && f.endsWith('.webp'));
  const sprites: Sprite[] = [];
  for (const id of atlasIds) {
    const meta = await sharp(read(id)).metadata();
    sprites.push({ id, w: meta.width, h: meta.height });
  }
  const sheets = packSprites(sprites);
  for (const [i, sheet] of sheets.entries()) {
    const image = await sharp({
      create: {
        width: sheet.width,
        height: sheet.height,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite(sheet.sprites.map((s) => ({ input: read(s.id), left: s.x, top: s.y })))
      .webp({ quality: WEBP_QUALITY, alphaQuality: 100 })
      .toBuffer();
    const imagePath = hashedName(`atlas/buildings-${i}.webp`, image);
    files.set(imagePath, image);
    const json = Buffer.from(JSON.stringify(spritesheetJson(sheet, posix.basename(imagePath))));
    const jsonPath = hashedName(`atlas/buildings-${i}.json`, json);
    files.set(jsonPath, json);
    for (const s of sheet.sprites)
      place[s.id] = { file: imagePath, sheet: jsonPath, frame: { x: s.x, y: s.y, w: s.w, h: s.h } };
  }
  for (const id of pack.files) {
    if (place[id] !== undefined) continue;
    const bytes = read(id);
    const path = id.startsWith(HUB_PREFIX) ? id : hashedName(id, bytes);
    files.set(path, bytes);
    place[id] = { file: path };
  }

  const paths = [...files.keys()].sort();
  const output = {
    files: Object.fromEntries(
      paths.map((p) => {
        const b = files.get(p) ?? new Uint8Array();
        return [p, { sha256: sha256Hex(b), bytes: b.length }];
      }),
    ),
    assets: Object.fromEntries(
      Object.keys(place)
        .sort()
        .map((id) => [id, place[id]]),
    ),
  };
  const built: Record<string, unknown> = { ...source, output };
  const sha256 = manifestDigest(built);
  built['integrity'] = { sha256, signature: signDigest(sha256, signingKey) };
  SkinManifest.parse(built);

  for (const [p, b] of files) {
    mkdirSync(dirname(join(outDir, p)), { recursive: true });
    writeFileSync(join(outDir, p), b);
  }
  const manifestBytes = Buffer.from(`${JSON.stringify(built, null, 2)}\n`);
  writeFileSync(join(outDir, 'manifest.json'), manifestBytes);

  const firstFrame = new Map<string, number>([
    ['manifest.json', transferSize('manifest.json', manifestBytes)],
  ]);
  for (const id of manifest.firstFrame) {
    const p = place[id];
    if (p === undefined) continue;
    for (const f of [p.file, p.sheet]) {
      if (f === undefined || firstFrame.has(f)) continue;
      firstFrame.set(f, transferSize(f, files.get(f) ?? new Uint8Array()));
    }
  }
  // What the hub shows of the field before the match (З963).
  for (const id of [manifest.hub?.still, manifest.hub?.drift?.near, manifest.hub?.drift?.high])
    if (id !== undefined) firstFrame.set(id, transferSize(id, files.get(id) ?? new Uint8Array()));
  return { outDir, manifest: built, budget: budgetReport(firstFrame, clientBytes) };
}
