/** Island plan I-V2 with I-R3: the vignette follows the chrome on every covered edge of the canvas. */
import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { drawEdgeVignette, VIGNETTE_FADE } from './atmosphere.ts';

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };

function bounds(edges: Partial<typeof NONE>): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  const g = new Graphics();
  drawEdgeVignette(g, 600, 500, { ...NONE, ...edges }, 0);
  return g.getLocalBounds();
}

describe('edge vignette (I-V2, I-R3)', () => {
  it('draws nothing when nothing covers the canvas', () => {
    const g = new Graphics();
    drawEdgeVignette(g, 600, 500, NONE, 0);
    expect(g.getLocalBounds().width).toBe(0);
  });

  it('shades under the HUD on top, from the edge to a fade past it', () => {
    const b = bounds({ top: 60 });
    expect(b.minY).toBe(0);
    expect(b.maxY).toBeCloseTo(60 + VIGNETTE_FADE, 0);
    expect(b.maxX).toBe(600);
  });

  it('shades a side panel on the left and on the right', () => {
    expect(bounds({ left: 100 }).maxX).toBeCloseTo(100 + VIGNETTE_FADE, 0);
    const r = bounds({ right: 100 });
    expect(r.minX).toBeCloseTo(600 - 100 - VIGNETTE_FADE, 0);
    expect(r.maxX).toBeLessThanOrEqual(601);
  });

  it('stays inside the canvas for chrome wider than it', () => {
    const b = bounds({ top: 900, left: 900, right: 900, bottom: 900 });
    expect(b.minX).toBeGreaterThanOrEqual(0);
    expect(b.minY).toBeGreaterThanOrEqual(0);
    expect(b.maxX).toBeLessThanOrEqual(601);
    expect(b.maxY).toBeLessThanOrEqual(501);
  });
});
