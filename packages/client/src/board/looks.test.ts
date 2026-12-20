/** Issue 112: pawn colours and dice materials of the catalogue map to design tokens, readable on the board. */
import { COSMETICS } from '@rollisle/skins';
import { describe, expect, it } from 'vitest';
import { colors } from '../design/tokens.ts';
import { BASE_DICE, boardLooks, diceLook, pawnToken } from './looks.ts';

const known = (t: string): boolean => colors[t] !== undefined;

/** WCAG 2.1 contrast of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string): number => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('board looks (issue 112)', () => {
  it('every pawn colour of the catalogue has its token', () => {
    const items = COSMETICS.filter((i) => i.class === 'pawnColor');
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) expect(known(pawnToken(i.id) ?? '')).toBe(true);
  });

  it('every dice material has a face and pips at ≥3:1; the base one is the card-white die', () => {
    for (const i of COSMETICS.filter((x) => x.class === 'diceMaterial')) {
      const look = diceLook(i.id);
      if (i.source.kind === 'base') {
        expect(look).toBe(BASE_DICE);
        continue;
      }
      const face = colors[look.face];
      const pip = colors[look.pip];
      expect(face).toBeDefined();
      expect(pip).toBeDefined();
      expect(contrast(face ?? '', pip ?? '')).toBeGreaterThanOrEqual(3);
    }
  });

  it('maps seats to players; nothing worn or an unknown item gives the base look', () => {
    const looks = boardLooks(
      new Map([
        [0, { pawnColor: 'pawnColor.mint', diceMaterial: 'diceMaterial.oak' }],
        [1, { title: 'title.housewarming' }],
        [2, { pawnColor: 'pawnColor.not-yet', diceMaterial: 'diceMaterial.not-yet' }],
        [3, { diceMaterial: 'diceMaterial.river-glass' }],
      ]),
      (seat) => seat + 1,
      known,
    );
    expect([...looks.keys()]).toEqual([1, 4]);
    expect(looks.get(1)).toEqual({
      pawn: 'cosmetic-pawn-mint',
      dice: { face: 'cosmetic-dice-oak', pip: 'cosmetic-dice-oak-pip' },
    });
    expect(looks.get(4)?.pawn).toBeNull();
    expect(pawnToken(undefined)).toBeNull();
    expect(pawnToken('frame.rope')).toBeNull();
    expect(diceLook(undefined)).toBe(BASE_DICE);
  });
});
