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
import { fadeIn, hopAlong, stopMotionOf, visibleHops, type Movable } from './hop.ts';
import {
  COUNT_UP_MS,
  FADE_MS,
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
          // Token against the camera's look point, in screen px. Near the board's edge the frame is clamped to the
          // board (no empty space shown), which moves the picture, not the camera's aim.
          const { x, y, zoom } = cam.look;
          const dx = (t.x - x) * zoom;
          const dy = (t.y - y) * zoom;
          worst = Math.max(worst, Math.hypot(dx, dy) / (W / 2));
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

  it('grouped hops touch down on cells: 8 cells = 3 + 3 + 2', () => {
    const path = Array.from({ length: 9 }, (_, k) => ({ x: 10 * k, y: 0 }));
    const t = token();
    const ms = 300;
    hopAlong(t, path, ms, false, visibleHops(8, 'fast'));
    const downs = new Set<number>();
    for (let at = 0; at <= ms + 1; at += 1) {
      // On the ground (between hops) the token is on a cell.
      if (t.y > -0.2 && t.x > 0) {
        expect(Math.abs(t.x - 10 * Math.round(t.x / 10))).toBeLessThan(0.5);
        downs.add(10 * Math.round(t.x / 10));
      }
      advanceMotion(1);
    }
    expect([...downs]).toEqual([30, 60, 80]);
  });

  it('placing the token stops a running hop (catch-up jump)', () => {
    const path = Array.from({ length: 6 }, (_, k) => ({ x: 10 * k, y: 0 }));
    const t = token();
    hopAlong(t, path, 600, true);
    run(100);
    stopMotionOf(t);
    t.x = 500;
    run(700);
    expect(t.x).toBe(500);
    expect(liveTweens()).toBe(0);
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
    fadeIn(t, FADE_MS);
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
