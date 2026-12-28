/** A skin brings its own corner, event and tax signs in its pack (spec §25 З540). */
import { createRulesetConfig } from '@rollisle/engine';
import type { SkinManifest } from '@rollisle/skins';
import { describe, expect, it } from 'vitest';
import { packSign } from './pieceArt.ts';

const board = createRulesetConfig(40, 4).board;
const pack = (asset: (index: number) => string) => ({
  cells: Object.fromEntries(
    board.map((_, i) => [String(i), { asset: asset(i) }]),
  ) as unknown as SkinManifest['cells'],
});

describe('signs from the pack', () => {
  it('corner, event and tax cells take the picture the pack gives them', () => {
    const skin = pack((i) => `pieces/${i}.webp`);
    const signs = board.flatMap((c, i) => {
      const sign = packSign(skin, i, c.kind);
      return sign === null ? [] : [[i, sign]];
    });
    expect(signs).toEqual([0, 2, 6, 7, 8, 16, 18, 22, 23, 24].map((i) => [i, `pieces/${i}.webp`]));
  });

  it('a placeholder is not a picture: the client keeps its own', () => {
    const skin = pack(() => 'placeholder/placeholder.svg');
    expect(board.map((c, i) => packSign(skin, i, c.kind)).filter((s) => s !== null)).toEqual([]);
  });

  it('a cell the pack does not have has no sign', () => {
    expect(packSign({ cells: {} }, 0, 'start')).toBeNull();
  });
});
