/** Island plan I-V3: corners stand out, each on a raised plaque of its own colour. */
import { describe, expect, it } from 'vitest';
import { colorNumber } from '../design/tokens.ts';
import { cornerPlaque, CORNER_SIGN, drawPlaque } from './atmosphere.ts';

describe('corner plaques (I-V3)', () => {
  it('gives the four corners four different colours and nothing to other cells', () => {
    const corners = ['start', 'jail', 'fair', 'goToJail'].map(cornerPlaque);
    expect(corners.every((c) => c !== null)).toBe(true);
    expect(new Set(corners.map((c) => colorNumber(c as string))).size).toBe(4);
    for (const k of ['property', 'infra', 'event', 'tax']) expect(cornerPlaque(k)).toBeNull();
  });

  it('draws the sign bigger than a cell icon, as a 2:1 disc around the cell', () => {
    expect(CORNER_SIGN).toBeGreaterThan(1.2);
    const size = 30;
    const b = drawPlaque({ x: 100, y: 50 }, size, 2, 0xa84a22).getLocalBounds();
    expect(b.width).toBeGreaterThan(size * 0.95);
    expect(b.width).toBeLessThan(size * 1.25);
    expect(b.height).toBeLessThan(b.width * 0.75);
    expect((b.minX + b.maxX) / 2).toBeCloseTo(100, -1);
  });
});
