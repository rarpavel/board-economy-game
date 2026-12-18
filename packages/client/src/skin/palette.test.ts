/** #117 decision 4: the room skin's group accents on the match screen. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from '@rollisle/skins';
import { listPacks, readPack } from '@rollisle/skins/pack';
import { color } from '../design/tokens.ts';
import { hexNumber, skinGroupVars } from './palette.ts';

const island = SkinManifest.parse(
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL('../../../skins/packs/island/0.2.0/manifest.json', import.meta.url)),
      'utf8',
    ),
  ),
);

describe('skin palette', () => {
  it('maps the pack group colours to the group custom properties', () => {
    expect(skinGroupVars(island)).toEqual({
      '--group-a': '#12707a',
      '--group-b': '#8a6200',
      '--group-c': '#a4482a',
      '--group-d': '#a83a64',
      '--group-e': '#3b4a9e',
      '--group-f': '#7a2f6b',
    });
  });

  it('leaves the design tokens alone without a pack or without its own board', () => {
    expect(skinGroupVars(null)).toBeUndefined();
    expect(skinGroupVars({ ...island, environment: undefined })).toBeUndefined();
  });

  it('turns #rrggbb into a PixiJS colour', () => {
    expect(hexNumber('#12707a')).toBe(0x12707a);
  });
});

function luminance(hex: string): number {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r = 0, g = 0, b = 0] = v.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string): number => {
  const [hi = 0, lo = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const PACKS = fileURLToPath(new URL('../../../skins/packs', import.meta.url));

describe('group accents of packs with their own board (D172: graphics ≥3:1)', () => {
  it.each(listPacks(PACKS))('%s', (dir) => {
    const m = SkinManifest.parse(readPack(dir).manifest);
    if (m.environment === undefined) return;
    for (const [g, { color: c }] of Object.entries(m.groups)) {
      for (const bg of [color('road'), color('card'), m.environment.shore, m.environment.ground]) {
        expect(contrast(c, bg), `group ${g} ${c} on ${bg}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
