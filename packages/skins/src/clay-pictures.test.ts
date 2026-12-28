/**
 * ua/1.2.0 and island/1.2.0 (issues 82, 86, 87, 210): the event cards, global events and role characters in the clay
 * style of the buildings, and the island's own volcano and shell, instead of the flat drafts. Rendered by
 * tools/skin-art (cards.py, portraits.py, pieces.py). Nothing but pictures changes against the version before.
 */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from './manifest.ts';
import { readPack } from './pack.ts';

const dir = (id: string, version: string): string =>
  fileURLToPath(new URL(`../packs/${id}/${version}`, import.meta.url));

/** A manifest without its version, picture paths and the note of where the pictures come from. */
function rest(m: SkinManifest): unknown {
  const cards = Object.fromEntries(Object.entries(m.cards).map(([k, c]) => [k, { ...c, art: '' }]));
  const roles = Object.fromEntries(
    Object.entries(m.roles).map(([k, r]) => [k, { ...r, portrait: '' }]),
  );
  const environment =
    m.environment === undefined ? undefined : { ...m.environment, centre: '', ornament: '' };
  const firstFrame = m.firstFrame.map((f) => f.replace(/^(environment\/.+)\.svg$/, '$1.webp'));
  const legal = { ...m.legal, sources: [] };
  return { ...m, version: '', cards, roles, environment, firstFrame, legal };
}

/** Width and height of a lossy or extended WebP file. */
function webpSize(file: string): readonly [number, number] {
  const b = readFileSync(file);
  expect(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), file).toBe('RIFFWEBP');
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  expect(kind, file).toBe('VP8X');
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
}

describe.each([
  ['ua', '1.1.1'],
  ['island', '1.1.0'],
])('%s/1.2.0 clay pictures', (id, before) => {
  const next = SkinManifest.parse(readPack(dir(id, '1.2.0')).manifest);
  const file = (asset: string): string => join(dir(id, '1.2.0'), 'assets', asset);
  const cards = Object.values(next.cards).map((c) => c.art);
  const portraits = Object.values(next.roles).map((r) => r.portrait);

  it(`changes only the pictures against ${before}`, () => {
    expect(next.version).toBe('1.2.0');
    expect(rest(next)).toEqual(rest(SkinManifest.parse(readPack(dir(id, before)).manifest)));
  });

  it('has its own picture for every card (16:9) and every character (4:5)', () => {
    expect(new Set([...cards, ...portraits]).size).toBe(26);
    for (const a of cards) expect(webpSize(file(a)), a).toEqual([800, 450]);
    for (const a of portraits) expect(webpSize(file(a)), a).toEqual([384, 480]);
  });

  it('keeps a picture light enough to arrive before its card is read', () => {
    for (const a of [...cards, ...portraits])
      expect(statSync(file(a)).size, a).toBeLessThan(60_000);
  });

  it('keeps the frames of the volcano and the ornament: the board places them by their shape', () => {
    if (next.environment === undefined) return;
    const [w, h] = webpSize(file(next.environment.centre));
    expect(w / h).toBeCloseTo(260 / 200, 2);
    const [ow, oh] = webpSize(file(next.environment.ornament));
    expect(ow / oh).toBeCloseTo(2, 2);
  });
});
