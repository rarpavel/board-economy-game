/**
 * ua/1.1.0 and island/1.1.0 (issues 86, 87, 210): draft vector art for every event card and role character, drawn by
 * tools/skin-art/vignettes.py. Against 1.0.0 only the version, `cards[*].art` and `roles[*].portrait` change; the art
 * is still marked as a draft. Each image is a plain SVG with no text, script or outside reference.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from './manifest.ts';
import { readPack } from './pack.ts';

const dir = (id: string, version: string): string =>
  fileURLToPath(new URL(`../packs/${id}/${version}`, import.meta.url));

/** A manifest without the fields 1.1.0 changes. */
function comparable(m: SkinManifest): unknown {
  const cards = Object.fromEntries(Object.entries(m.cards).map(([k, c]) => [k, { ...c, art: '' }]));
  const roles = Object.fromEntries(
    Object.entries(m.roles).map(([k, r]) => [k, { ...r, portrait: '' }]),
  );
  return { ...m, version: '', cards, roles };
}

describe.each(['ua', 'island'])('%s/1.1.0 card art', (id) => {
  const next = SkinManifest.parse(readPack(dir(id, '1.1.0')).manifest);
  const prev = SkinManifest.parse(readPack(dir(id, '1.0.0')).manifest);

  it('changes only the card art and the portraits against 1.0.0', () => {
    expect(next.version).toBe('1.1.0');
    expect(next.draft).toBe(false);
    expect(next.artDraft).toBe(true);
    expect(comparable(next)).toEqual(comparable(prev));
  });

  it('has its own picture for every card and every role', () => {
    const art = [
      ...Object.values(next.cards).map((c) => c.art),
      ...Object.values(next.roles).map((r) => r.portrait),
    ];
    expect(art).toHaveLength(26);
    expect(new Set(art).size).toBe(26);
    for (const a of art) expect(a).toMatch(/^(cards|roles)\/[a-z0-9]+\.svg$/);
  });

  it('every image is a plain SVG: a fixed frame, no text, script or outside reference', () => {
    const files = [
      ...Object.values(next.cards).map((c) => [c.art, '0 0 320 180'] as const),
      ...Object.values(next.roles).map((r) => [r.portrait, '0 0 160 200'] as const),
    ];
    for (const [file, box] of files) {
      const svg = readFileSync(join(dir(id, '1.1.0'), 'assets', file), 'utf8');
      expect(svg, file).toMatch(
        new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">`),
      );
      expect(svg, file).not.toMatch(/<text|<script|<image|<foreignObject|href=|on[a-z]+=/i);
    }
  });
});
