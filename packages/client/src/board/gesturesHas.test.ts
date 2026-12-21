import { describe, expect, it } from 'vitest';
import { GestureTracker } from './gestures.ts';

// Re-audit r3 island 2 H1: the board's pointerup listener sits on window; a release that went down elsewhere
// (a zoom button) is told apart by `has`, so the last drag's flag cannot swallow that button's click.
describe('GestureTracker.has', () => {
  it('knows only the pointers that went down on the board', () => {
    const g = new GestureTracker();
    g.down(1, { x: 0, y: 0 });
    g.move(1, { x: 60, y: 0 });
    expect(g.has(1)).toBe(true);
    g.up(1, { x: 60, y: 0 }, 100);
    expect(g.has(1)).toBe(false);
    // The drag flag outlives the gesture until the next contact on the board…
    expect(g.dragging).toBe(true);
    // …but a pointer that went down on a button is not the board's.
    expect(g.has(2)).toBe(false);
  });
});
