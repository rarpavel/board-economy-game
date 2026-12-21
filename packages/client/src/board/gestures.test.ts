import { describe, expect, it } from 'vitest';
import { GestureTracker } from './gestures.ts';

const p = (x: number, y: number) => ({ x, y });

describe('island gestures (island plan I-G1)', () => {
  it('a finger that comes up where it went down is a tap', () => {
    const g = new GestureTracker();
    g.down(1, p(100, 100));
    expect(g.move(1, p(103, 102))).toEqual([]);
    expect(g.up(1, p(103, 102), 0)).toEqual([{ kind: 'tap', x: 103, y: 102 }]);
  });

  it('past the slop it pans with the finger and never taps', () => {
    const g = new GestureTracker();
    g.down(1, p(100, 100));
    g.move(1, p(105, 100));
    expect(g.move(1, p(120, 100))).toEqual([{ kind: 'pan', dx: 15, dy: 0 }]);
    expect(g.move(1, p(120, 130))).toEqual([{ kind: 'pan', dx: 0, dy: 30 }]);
    expect(g.dragging).toBe(true);
    expect(g.up(1, p(120, 130), 0)).toEqual([]);
  });

  it('two quick taps close together are a double tap; slow or far ones are two taps', () => {
    const g = new GestureTracker();
    g.down(1, p(50, 50));
    g.up(1, p(50, 50), 1000);
    g.down(2, p(60, 55));
    expect(g.up(2, p(60, 55), 1200)).toEqual([{ kind: 'doubleTap', x: 60, y: 55 }]);
    // A third tap starts over.
    g.down(3, p(60, 55));
    expect(g.up(3, p(60, 55), 1300)).toEqual([{ kind: 'tap', x: 60, y: 55 }]);
    g.down(4, p(60, 55));
    expect(g.up(4, p(60, 55), 1700)).toEqual([{ kind: 'tap', x: 60, y: 55 }]);
    g.down(5, p(200, 55));
    expect(g.up(5, p(200, 55), 1750)).toEqual([{ kind: 'tap', x: 200, y: 55 }]);
  });

  it('two fingers spreading zoom in about their midpoint, moving together pan', () => {
    const g = new GestureTracker();
    g.down(1, p(100, 100));
    g.down(2, p(200, 100));
    expect(g.move(2, p(300, 100))).toEqual([
      { kind: 'pan', dx: 50, dy: 0 },
      { kind: 'zoom', factor: 2, x: 200, y: 100 },
    ]);
    expect(g.move(1, p(100, 120))).toEqual([
      { kind: 'pan', dx: 0, dy: 10 },
      expect.objectContaining({ kind: 'zoom', x: 200, y: 110 }),
    ]);
  });

  it('a pinch never ends in a tap, also when the fingers barely moved', () => {
    const g = new GestureTracker();
    g.down(1, p(100, 100));
    g.down(2, p(200, 100));
    expect(g.up(2, p(200, 100), 0)).toEqual([]);
    expect(g.up(1, p(100, 100), 10)).toEqual([]);
    // The next contact is fresh.
    g.down(3, p(10, 10));
    expect(g.up(3, p(10, 10), 500)).toEqual([{ kind: 'tap', x: 10, y: 10 }]);
  });

  it('a cancelled pointer ends without a tap', () => {
    const g = new GestureTracker();
    g.down(1, p(100, 100));
    g.cancel(1);
    expect(g.up(1, p(100, 100), 0)).toEqual([]);
    expect(g.count).toBe(0);
  });
});

describe('island gestures: lost pointers (island plan I-G1)', () => {
  it('reset forgets a pointer whose pointerup never came, so the next tap is a tap again', () => {
    const g = new GestureTracker();
    g.down(1, p(0, 0));
    g.reset();
    g.down(2, p(10, 10));
    expect(g.up(2, p(10, 10), 0)).toEqual([{ kind: 'tap', x: 10, y: 10 }]);
  });
});
