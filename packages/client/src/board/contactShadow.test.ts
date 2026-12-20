/** Island plan I-V1: a property's slab casts a soft shadow on its tile, away from the light. */
import { describe, expect, it } from 'vitest';
import { BUILDING_WIDTH, contactShadow } from './diorama.ts';

describe('contact shadow under a plot (I-V1)', () => {
  it('stays within the slab footprint and falls to the right, away from the light', () => {
    const b = contactShadow().getLocalBounds();
    expect(b.width).toBeLessThan(BUILDING_WIDTH * 0.65);
    expect(b.width).toBeGreaterThan(BUILDING_WIDTH * 0.45);
    // A 2:1 iso footprint.
    expect(b.height).toBeCloseTo(b.width / 2, 0);
    expect((b.minX + b.maxX) / 2).toBeGreaterThan(0);
  });
});
