/**
 * Reads a skin pack from disk (`packs/<skinId>/<version>/manifest.json` + `assets/`, #77 decision 1). Node only:
 * tests, the build and CI use it; clients load the published pack.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export interface PackOnDisk {
  readonly dir: string;
  readonly manifest: unknown;
  /** Paths under `assets/`, with `/` separators. */
  readonly files: string[];
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

export function readPack(dir: string): PackOnDisk {
  const manifest: unknown = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  const assets = join(dir, 'assets');
  const files = walk(assets)
    .map((p) => relative(assets, p).split(sep).join('/'))
    .sort();
  return { dir, manifest, files };
}

/** Every pack under `packs/`: `<skinId>/<version>`. */
export function listPacks(packsDir: string): string[] {
  const out: string[] = [];
  for (const id of readdirSync(packsDir, { withFileTypes: true })) {
    if (!id.isDirectory()) continue;
    for (const v of readdirSync(join(packsDir, id.name), { withFileTypes: true })) {
      if (v.isDirectory()) out.push(join(packsDir, id.name, v.name));
    }
  }
  return out.sort();
}
