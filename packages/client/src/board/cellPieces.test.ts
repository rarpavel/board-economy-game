/** Issue 82: event and tax cells have pictures of their own, and pieces grow where the board is small on the page. */
import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { cellPiece, PIECE_GAIN, pieceGain } from './pieceArt.ts';

describe('event and tax cells in clay', () => {
  it('both skins have their own picture for every event and tax cell of the board', () => {
    const kinds = new Set(createRulesetConfig(40, 4).board.map((c) => c.kind));
    expect(kinds).toContain('event');
    expect(kinds).toContain('tax');
    const pictures = ['ua', 'island'].flatMap((s) => ['event', 'tax'].map((k) => cellPiece(s, k)));
    expect(pictures).not.toContain(null);
    expect(new Set(pictures).size).toBe(4);
  });

  it('other cells and unknown skins keep their icons', () => {
    expect(cellPiece('ua', 'property')).toBeNull();
    expect(cellPiece('ua', 'start')).toBeNull();
    expect(cellPiece('newer', 'tax')).toBeNull();
  });
});

describe('pieceGain', () => {
  it('leaves a desktop board alone and grows a phone’s pieces', () => {
    expect(pieceGain(42)).toBe(1);
    expect(pieceGain(36)).toBe(1);
    expect(pieceGain(28)).toBeCloseTo(PIECE_GAIN);
    expect(pieceGain(12)).toBeCloseTo(PIECE_GAIN);
  });

  it('never shrinks as the board shrinks', () => {
    for (let step = 45; step > 5; step--)
      expect(pieceGain(step - 1)).toBeGreaterThanOrEqual(pieceGain(step));
  });

  it('is 1 before the board has a size', () => {
    expect(pieceGain(0)).toBe(1);
    expect(pieceGain(Number.NaN)).toBe(1);
  });
});
