/**
 * ua/1.1.1 (spec §25 З502, D762): the infrastructure cells 5 and 21 no longer carry the classic game's ideas of a
 * railway and an electric company. Published packs are immutable, so the names come in a new version that changes
 * nothing else against 1.1.0.
 */
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from './manifest.ts';
import { readPack } from './pack.ts';

const pack = (version: string): SkinManifest =>
  SkinManifest.parse(
    readPack(fileURLToPath(new URL(`../packs/ua/${version}`, import.meta.url))).manifest,
  );

/** The manifest without the version, the two cells' names and their English texts. */
function rest(m: SkinManifest): unknown {
  const cells = Object.fromEntries(
    Object.entries(m.cells).map(([k, c]) =>
      k === '5' || k === '21'
        ? [k, { ...c, name: '', shortName: '', a11y: '', nameCheck: null }]
        : [k, c],
    ),
  );
  const en = Object.fromEntries(
    Object.entries(m.locales['en'] ?? {}).filter(([k]) => !/^cell\.(5|21)(\.|$)/.test(k)),
  );
  return { ...m, version: '', cells, locales: { ...m.locales, en } };
}

describe('ua/1.1.1 infrastructure names (З502)', () => {
  const next = pack('1.1.1');

  it.each([
    ['5', 'Трамвайне депо', 'Tram Depot'],
    ['21', 'Лінія передач', 'Pylon Line'],
  ])('cell %s is «%s» / «%s» on the board, in full and for screen readers', (cell, uk, en) => {
    expect(next.cells[cell]).toMatchObject({ name: uk, shortName: uk, a11y: uk });
    const texts = next.locales['en'];
    for (const key of [`cell.${cell}`, `cell.${cell}.short`, `cell.${cell}.a11y`])
      expect(texts?.[key], key).toBe(en);
  });

  it('changes only those names against 1.1.0', () => {
    expect(next.version).toBe('1.1.1');
    expect(rest(next)).toEqual(rest(pack('1.1.0')));
  });

  it('no text keeps the old names', () => {
    expect(JSON.stringify(next)).not.toMatch(/залізниц|енергомереж|railway|power grid/i);
  });
});
