/**
 * ua/1.2.1 and island/1.2.1: the art is final, so the manifests lose the `artDraft` mark. Published packs never change,
 * hence a new version; nothing else differs from 1.2.0. The placeholder that corners and event cells still name is not
 * a missing picture: the client draws its own signs there (client/src/board/pieceArt.ts).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from './manifest.ts';
import { readPack } from './pack.ts';

const pack = (id: string, version: string) =>
  readPack(fileURLToPath(new URL(`../packs/${id}/${version}`, import.meta.url)));

describe.each(['ua', 'island'])('%s/1.2.1', (id) => {
  const before = pack(id, '1.2.0');
  const next = pack(id, '1.2.1');

  it('is 1.2.0 without the mark of draft art', () => {
    const { artDraft, ...rest } = SkinManifest.parse(before.manifest);
    expect(artDraft).toBe(true);
    expect(SkinManifest.parse(next.manifest)).toEqual({ ...rest, version: '1.2.1' });
  });

  it('has the same pictures to the byte', () => {
    expect(next.files).toEqual(before.files);
    const bytes = (dir: string, file: string) => readFileSync(join(dir, 'assets', file));
    for (const f of next.files)
      expect(bytes(next.dir, f).equals(bytes(before.dir, f)), f).toBe(true);
  });
});
