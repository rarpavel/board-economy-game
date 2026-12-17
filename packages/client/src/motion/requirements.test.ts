/**
 * #90: the motion-engine requirements the prototype does not implement (docs/product/motion-engine-requirements.md
 * items 1–3, 7, 8; item 5 is in dice.test.ts, item 4 in e2e/dice-size.e2e.ts).
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import { ProjectedEvent } from '@rollisle/protocol';
import { boardGeometry, forwardPath } from '../board/path.ts';
import { advanceMotion, finishMotion, liveTweens } from './clock.ts';
import { Camera } from './camera.ts';
import { countUp } from './countUp.ts';
import { cameraCue, zoomFor } from './cues.ts';
import { fadeIn, hopAlong, visibleHops, type Movable } from './hop.ts';
import {
  COUNT_UP_MS,
  MIN_HOP_MS,
  OTHERS_FACTOR,
  TIMING,
  ZOOM,
  ZOOM_LONG,
  hopTotal,
} from './timing.ts';

afterEach(() => finishMotion());

const W = 600;
const H = 390;
const geo = boardGeometry(W, H, 40);
const cells = geo.cells.length;
const token = (): Movable => ({ x: 0, y: 0, scale: { x: 1, y: 1 } });
const parse = (e: WireEvent) => ProjectedEvent.parse(e);
/** The motion clock takes at most MAX_FRAME_MS per step, so long waits go frame by frame. */
const cell = (i: number): { x: number; y: number } => geo.cells[i] ?? { x: 0, y: 0 };
const run = (ms: number): void => {
  for (let left = ms; left > 0; left -= 16) advanceMotion(Math.min(16, left));
};

describe('item 1: the camera follows the path, not the chord', () => {
  it('long moves zoom less; the dice cue matches the move cue', () => {
    expect(zoomFor(8)).toBe(ZOOM);
    expect(zoomFor(9)).toBe(ZOOM_LONG);
    const dice = cameraCue(parse({ type: 'DICE_ROLLED', payload: { seat: 0, dice: [6, 5] } }), 0);
    const moved = cameraCue(
      parse({ type: 'MOVED', payload: { seat: 0, from: 0, to: 11, steps: 11 } }),
      0,
    );
    expect(dice?.kind === 'focus' && dice.zoom).toBe(ZOOM_LONG);
    expect(moved?.kind === 'follow' && moved.zoom).toBe(ZOOM_LONG);
  });

  it('token within 0.35 of the half viewport on every frame, n = 2…12 from every start cell', () => {
    let worst = 0;
    for (let from = 0; from < cells; from++) {
      for (let n = 2; n <= 12; n++) {
        const path = forwardPath(from, (from + n) % cells).map(cell);
        const t = token();
        const cam = new Camera({ width: W, height: H });
        t.x = cell(from).x;
        t.y = cell(from).y;
        cam.lookAt(t.x, t.y, zoomFor(n));
        cam.snap();
        cam.track(() => t, zoomFor(n));
        hopAlong(t, path, hopTotal(n, 'normal'), true);
        for (let ms = 0; ms < hopTotal(n, 'normal') + 400; ms += 16) {
          advanceMotion(16);
          cam.step(16);
          const { x, y, zoom } = cam.look;
          const dx = Math.abs(t.x - x) * zoom;
          const dy = Math.abs(t.y - y) * zoom;
          // The camera is clamped to the board near its edges, so measure against each axis' half viewport.
          worst = Math.max(worst, dx / (W / 2), dy / (H / 2));
        }
        finishMotion();
      }
    }
    expect(worst).toBeLessThanOrEqual(0.35);
  });
});

describe('item 2: «Швидкі» group hops from 8 cells', () => {
  it('fewer visible hops of 2–3 cells, each ≥ 100 ms, also on others’ turns', () => {
    expect(visibleHops(7, 'fast')).toBe(7);
    expect(visibleHops(12, 'normal')).toBe(12);
    for (let n = 8; n <= 12; n++) {
      const hops = visibleHops(n, 'fast');
      expect(n / hops).toBeGreaterThanOrEqual(2);
      expect(n / hops).toBeLessThanOrEqual(3);
      expect((hopTotal(n, 'fast') * OTHERS_FACTOR) / hops).toBeGreaterThanOrEqual(MIN_HOP_MS);
    }
  });

  it('the token rises once per visible hop and lands on the arrival cell', () => {
    const path = Array.from({ length: 13 }, (_, k) => ({ x: 10 * k, y: 0 }));
    const t = token();
    hopAlong(t, path, hopTotal(12, 'fast'), false, visibleHops(12, 'fast'));
    let rises = 0;
    let wasUp = false;
    for (let ms = 0; ms <= hopTotal(12, 'fast') + 16; ms += 4) {
      advanceMotion(4);
      const up = t.y < -1;
      if (up && !wasUp) rises++;
      wasUp = up;
    }
    expect(rises).toBe(4);
    expect(t.x).toBe(120);
    expect(t.y).toBe(0);
  });
});

describe('item 3: «Менше руху» fades the token in on its arrival cell', () => {
  it('camera is on the arrival cell first, then the token fades in over the slot', () => {
    const cam = new Camera({ width: W, height: H });
    cam.setMode('reduced');
    const land = cell(7);
    const t = { ...token(), alpha: 1, x: land.x, y: land.y };
    cam.track(() => t, ZOOM);
    cam.step(16);
    const camAtStart = cam.look;
    fadeIn(t, TIMING.reduced.dice);
    expect(t.alpha).toBe(0);
    advanceMotion(100);
    expect(t.alpha).toBeGreaterThan(0);
    expect(t.alpha).toBeLessThan(1);
    advanceMotion(120);
    expect(t.alpha).toBe(1);
    cam.step(16);
    expect(cam.look).toEqual(camAtStart);
    expect(liveTweens()).toBe(0);
  });
});

describe('item 7: counters shrink with k in «Швидкі»', () => {
  it('the results count-up takes COUNT_UP_MS × k per column', () => {
    const shown: number[][][] = [];
    countUp([[100, 200]], 'fast', (s) => shown.push(s.map((r) => [...r])));
    const column = COUNT_UP_MS * TIMING.fast.k;
    run(column * 2 + 16);
    expect(shown.at(-1)).toEqual([[100, 200]]);
    expect(liveTweens()).toBe(0);
  });
});

describe('item 8: others’ landing is visible in normal mode', () => {
  it('a squash follows the last hop', () => {
    const path = Array.from({ length: 6 }, (_, k) => ({ x: 10 * k, y: 0 }));
    const t = token();
    const ms = hopTotal(5, 'normal') * OTHERS_FACTOR;
    hopAlong(t, path, ms, true);
    run(ms + 1);
    let squash = 1;
    for (let k = 0; k < 20; k++) {
      advanceMotion(16);
      squash = Math.min(squash, t.scale.y);
    }
    expect(squash).toBeLessThan(0.9);
    run(400);
    expect([t.scale.x, t.scale.y]).toEqual([1, 1]);
  });
});
