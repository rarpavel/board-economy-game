import { describe, expect, it } from 'vitest';
import { isSlowDoubleTap, type PickTap } from './gestures.ts';

// Nightly e2e 24–28.12: a double tap of 313 ms came as two taps. The board had begun to move to the picked cell, the
// second tap met the water beside it, and the card the first tap had opened closed.
describe('isSlowDoubleTap', () => {
  const picked: PickTap = { cell: 9, t: 1_000, at: { x: 333, y: 410 } };

  it('the same spot keeps the pick, whatever the moving board shows there', () => {
    const at = { x: 335, y: 408 };
    expect(isSlowDoubleTap(picked, { cell: null, t: 1_313, at }, true)).toBe(true);
    expect(isSlowDoubleTap(picked, { cell: 10, t: 1_313, at }, true)).toBe(true);
  });

  it('the picked cell itself keeps the pick anywhere on it', () => {
    expect(isSlowDoubleTap(picked, { cell: 9, t: 1_400, at: { x: 290, y: 350 } }, true)).toBe(true);
  });

  it('a neighbour tapped before the board moves is a new pick', () => {
    const at = { x: 350, y: 410 };
    expect(isSlowDoubleTap(picked, { cell: 10, t: 1_250, at }, false)).toBe(false);
  });

  it('another cell elsewhere is a new pick', () => {
    expect(isSlowDoubleTap(picked, { cell: 10, t: 1_313, at: { x: 290, y: 350 } }, true)).toBe(
      false,
    );
  });

  it('a later tap closes the card again', () => {
    expect(isSlowDoubleTap(picked, { cell: 9, t: 1_600, at: picked.at }, true)).toBe(false);
  });
});
