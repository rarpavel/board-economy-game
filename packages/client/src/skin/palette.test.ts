/** #117 decision 4: the room skin's group accents on the match screen. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SkinManifest } from '@rollisle/skins';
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
      '--group-d': '#b8406e',
      '--group-e': '#3b4a9e',
      '--group-f': '#7a2f6b',
    });
  });

  it('leaves the design tokens alone without a pack', () => {
    expect(skinGroupVars(null)).toBeUndefined();
  });

  it('turns #rrggbb into a PixiJS colour', () => {
    expect(hexNumber('#12707a')).toBe(0x12707a);
  });
});
