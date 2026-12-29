/**
 * З963: the packs that carry the hub's pictures. Published packs never change, hence new versions: they differ from the
 * ones before only by those pictures. The build keeps the pictures' names, by which the client asks for them.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildPack, throwawayKeys } from './builder/index.ts';
import { SkinManifest } from './manifest.ts';
import { readPack } from './pack.ts';

const pack = (id: string, version: string) =>
  readPack(fileURLToPath(new URL(`../packs/${id}/${version}`, import.meta.url)));

describe.each([
  ['ua', '1.2.1', '1.3.0'],
  ['island', '1.2.1', '1.3.0'],
  ['fantasy', '1.0.0', '1.1.0'],
  ['space', '1.0.0', '1.1.0'],
  ['steam', '1.0.0', '1.1.0'],
  ['reef', '1.0.0', '1.1.0'],
])('%s', (id, was, now) => {
  const before = pack(id, was);
  const next = pack(id, now);

  it(`${now} is ${was} with the hub's pictures`, () => {
    const { hub, ...rest } = SkinManifest.parse(next.manifest);
    expect(hub).toBeDefined();
    expect({ ...rest, version: was }).toEqual(SkinManifest.parse(before.manifest));
    expect(next.files.filter((f) => !f.startsWith('hub/'))).toEqual(before.files);
    const bytes = (dir: string, file: string) => readFileSync(join(dir, 'assets', file));
    for (const f of before.files)
      expect(bytes(next.dir, f).equals(bytes(before.dir, f)), f).toBe(true);
  });
});

it('the build keeps the names of the hub pictures, signs them and counts the still in the budget', async () => {
  const out = mkdtempSync(join(tmpdir(), 'hub-art-'));
  try {
    const { dir } = pack('reef', '1.1.0');
    const built = await buildPack(dir, out, throwawayKeys().privateKey);
    const { output } = SkinManifest.parse(built.manifest);
    for (const f of ['hub/still.webp', 'hub/thumb.webp', 'hub/near.webp', 'hub/high.webp']) {
      expect(output?.assets[f]?.file).toBe(f);
      expect(output?.files[f]?.bytes).toBe(readFileSync(join(built.outDir, f)).length);
    }
    const old = await buildPack(pack('reef', '1.0.0').dir, out, throwawayKeys().privateKey);
    expect(built.budget.total - old.budget.total).toBeGreaterThan(60_000);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
