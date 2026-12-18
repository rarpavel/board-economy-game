/**
 * The release packs ua/1.0.0 and island/1.0.0 (#84 decision 1, #117 decision 1): the same content as the last draft
 * version, with `draft: false` (texts are complete in UK and EN, every name check is recorded) and `artDraft: true`
 * (buildings are final, the other art is still a placeholder). The production client refuses a draft pack, so these
 * are the first packs it can draw.
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from './manifest.ts';
import { readPack } from './pack.ts';

const pack = (id: string, version: string): Record<string, unknown> =>
  readPack(fileURLToPath(new URL(`../packs/${id}/${version}`, import.meta.url))).manifest as Record<
    string,
    unknown
  >;

/** A manifest without the fields a release changes. */
function comparable(m: Record<string, unknown>): unknown {
  const cells = Object.fromEntries(
    Object.entries(m['cells'] as Record<string, Record<string, unknown>>).map(([k, c]) => [
      k,
      { ...c, nameCheck: null },
    ]),
  );
  return { ...m, version: '', draft: null, artDraft: null, cells };
}

describe.each([
  ['ua', '0.2.0'],
  ['island', '0.3.0'],
])('%s/1.0.0', (id, draftVersion) => {
  const raw = pack(id, '1.0.0');

  it('is a release pack: not a draft, art still marked as draft', () => {
    const m = SkinManifest.parse(raw);
    expect(m.version).toBe('1.0.0');
    expect(m.draft).toBe(false);
    expect(m.artDraft).toBe(true);
  });

  it('records a dated name check for every cell', () => {
    const m = SkinManifest.parse(raw);
    for (const cell of Object.values(m.cells)) {
      expect(cell.nameCheck.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(cell.nameCheck.source).not.toBe('pending');
      expect(cell.nameCheck.result).not.toBe('pending');
    }
  });

  it(`changes nothing else against ${draftVersion}`, () => {
    expect(comparable(raw)).toEqual(comparable(pack(id, draftVersion)));
  });
});
