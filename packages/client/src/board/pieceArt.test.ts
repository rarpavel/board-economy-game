/** The clay pictures of pawns, dice and corners (issues 86, 87, 211): every item and skin has its own. */
import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { COSMETICS } from '@rollisle/skins';
import { diceLook } from './looks.ts';
import { cornerPiece, diePiece, pawnPiece, pieceFrame, SHEET } from './pieceArt.ts';
import { drawSetFigure, PAWN_SETS } from './pawnShapes.ts';

const CORNERS = ['start', 'jail', 'fair', 'goToJail'];

describe('clay pictures of the board', () => {
  it('every pawn set of the catalogue has five figures of its own', () => {
    const sets = COSMETICS.filter((i) => i.class === 'pawnSet' && i.id !== 'pawnSet.base');
    expect(sets.length).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (const { id } of sets)
      for (const player of [1, 2, 3, 4, 5]) seen.add(pawnPiece(id, player));
    expect(seen.size).toBe(sets.length * 5);
    expect(seen).not.toContain('pawns-pawn');
  });

  it('a player without a set, or with one this bundle does not know, stands as the base pawn', () => {
    expect(pawnPiece(null, 2)).toBe('pawns-pawn');
    expect(pawnPiece('pawnSet.newer', 2)).toBe('pawns-pawn');
  });

  it('every dice material of the catalogue has its own die', () => {
    const items = COSMETICS.filter((i) => i.class === 'diceMaterial');
    expect(new Set(items.map((i) => diePiece(diceLook(i.id).face))).size).toBe(items.length);
    expect(diePiece('cosmetic-dice-newer')).toBe('dice-base');
  });

  it('both skins have four corner signs; other cells and skins have none', () => {
    const signs = ['ua', 'island'].flatMap((s) => CORNERS.map((c) => cornerPiece(s, c)));
    expect(signs).not.toContain(null);
    expect(new Set(signs).size).toBe(8);
    expect(cornerPiece('ua', 'event')).toBeNull();
    expect(cornerPiece('newer', 'start')).toBeNull();
  });

  it('frames lie inside the sheet and do not overlap', () => {
    const frames = [
      ...CORNERS.flatMap((c) => [cornerPiece('ua', c), cornerPiece('island', c)]),
      pawnPiece(null, 1),
      diePiece('card'),
    ].flatMap((n) => (n === null ? [] : [pieceFrame(n)]));
    frames.forEach((a, i) => {
      expect(a.x + a.width).toBeLessThanOrEqual(SHEET.width);
      expect(a.y + a.height).toBeLessThanOrEqual(SHEET.height);
      for (const b of frames.slice(i + 1))
        expect(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
        ).toBe(true);
    });
  });

  it('the vector figure of every set still draws while the pictures load', () => {
    for (const id of Object.keys(PAWN_SETS))
      for (const player of [1, 2, 3, 4, 5])
        expect(
          drawSetFigure(new Graphics(), id, player, 3, {
            fill: 0xffffff,
            ink: { width: 1, color: 0 },
          }),
        ).toBe(true);
  });
});
