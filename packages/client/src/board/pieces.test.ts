/** The clay pictures on the board: their loading, and how much room a pawn takes (taps and names go by its bounds). */
import { Assets, Graphics, Texture } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pawnPiece, type PieceName, SHEET } from './pieceArt.ts';
import { drawPawnPiece, loadPieces, type Pieces } from './pieces.ts';

const pieces: Pieces = { texture: () => new Texture(), fair: new Texture() };
const pawns: readonly PieceName[] = [
  pawnPiece(null, 1),
  ...['pawnSet.island-crafts', 'pawnSet.towers-and-lights'].flatMap((id) =>
    [1, 2, 3, 4, 5].map((player) => pawnPiece(id, player)),
  ),
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a clay pawn on the board', () => {
  it.each(pawns)('%s takes the room of its figure, not of its picture (16 × 24)', (name) => {
    const g = new Graphics();
    drawPawnPiece(g, pieces, 'pawns-base', 0x336699, 10);
    drawPawnPiece(g, pieces, name, 0x336699, 10);
    const b = g.getLocalBounds();
    expect(b.width).toBeLessThan(135);
    expect(b.height).toBeLessThan(215);
    // Stands on the origin.
    expect(b.minX).toBeLessThan(0);
    expect(b.maxX).toBeGreaterThan(0);
    expect(b.maxY).toBeGreaterThan(0);
    expect(b.maxY).toBeLessThan(40);
  });
});

describe('loadPieces', () => {
  it('gives null when a picture fails, tries again next time, then keeps what it loaded', async () => {
    const load = vi.spyOn(Assets, 'load').mockRejectedValue(new Error('offline'));
    await expect(loadPieces()).resolves.toBeNull();

    load.mockImplementation(() => Promise.resolve(new Texture()) as never);
    const loaded = await loadPieces();
    expect(loaded).not.toBeNull();
    expect(loaded?.texture('dice-base')).toBe(loaded?.texture('dice-base'));
    expect(load).toHaveBeenCalledWith(expect.objectContaining({ src: SHEET.url }));

    const calls = load.mock.calls.length;
    await expect(loadPieces()).resolves.toBe(loaded);
    expect(load).toHaveBeenCalledTimes(calls);
  });
});
