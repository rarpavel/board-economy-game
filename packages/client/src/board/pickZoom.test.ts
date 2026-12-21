import { describe, expect, it } from 'vitest';
import { MAX_MANUAL_ZOOM, pickZoom } from './boardView.ts';

describe('pickZoom (island plan I-G3: the camera comes to a picked cell instead of a magnifier)', () => {
  it('zooms a small cell in until it reaches the target size', () => {
    // 22 px at the whole board, 44 px wanted: twice the zoom.
    expect(pickZoom(22, 1, 1, 44)).toBeCloseTo(2);
    // Already shown at ×1.2 and 33 px: ×1.6 makes it 44 px.
    expect(pickZoom(33, 1.2, 1.2, 44)).toBeCloseTo(1.6);
  });

  it('stops at the closest manual zoom, where the cached island stays sharp', () => {
    expect(pickZoom(10, 1, 1, 44)).toBe(MAX_MANUAL_ZOOM);
  });

  it('never zooms out from where the camera already heads', () => {
    expect(pickZoom(40, 1, 1.9, 44)).toBe(1.9);
  });

  it('leaves a cell that is big enough, or has no size, where it is', () => {
    expect(pickZoom(44, 1, 1, 44)).toBeNull();
    expect(pickZoom(60, 1.6, 1.6, 44)).toBeNull();
    expect(pickZoom(0, 1, 1, 44)).toBeNull();
    expect(pickZoom(Number.NaN, 1, 1, 44)).toBeNull();
  });
});
