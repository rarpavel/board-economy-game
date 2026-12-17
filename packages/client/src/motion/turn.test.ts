/**
 * A whole own turn through the motion queue, camera and cues with a fake ticker (#88 acceptance): a 7-cell move with a
 * purchase in normal mode ends in 2.8–3.2 s with one zoom in and one zoom out; others' turns ×0.7 without zoom.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import { finishMotion, liveTweens } from './clock.ts';
import { Camera } from './camera.ts';
import { cameraCue } from './cues.ts';
import { hopAlong, type Movable } from './hop.ts';
import { MotionQueue } from './queue.ts';
import { OTHERS_FACTOR, ZOOM } from './timing.ts';

const ME = 0;
const ev = (type: string, payload: WireEvent['payload']): WireEvent => ({ type, payload });
const at = (cell: number): { x: number; y: number } => ({ x: 20 * cell, y: 100 });

function turn(seat: number, steps: number, buy: boolean): WireEvent[] {
  return [
    ev('TURN_STARTED', { seat, turnId: 1 }),
    ev('DICE_ROLLED', { seat, dice: [3, 4] }),
    ev('MOVED', { seat, from: 0, to: steps, steps }),
    ...(buy ? [ev('PROPERTY_BOUGHT', { seat, cell: steps, price: 190 })] : []),
  ];
}

function harness() {
  const token: Movable = { ...at(0), scale: { x: 1, y: 1 } };
  const cam = new Camera({ width: 600, height: 390 });
  const durations: [string, number][] = [];
  let turnSeat: number | null = null;
  let running = false;
  const q = new MotionQueue(
    {
      onPlay: ({ event: e, durationMs }) => {
        durations.push([e.type, durationMs]);
        if (e.type === 'TURN_STARTED') turnSeat = e.payload.seat;
        const cue = cameraCue(e, ME);
        if (cue?.kind === 'focus') cam.lookAt(token.x, token.y, ZOOM);
        else if (cue?.kind === 'follow') cam.track(() => token, ZOOM);
        else if (cue?.kind === 'overview') cam.overview();
        if (e.type === 'MOVED') {
          const cells = Array.from({ length: e.payload.steps + 1 }, (_, k) => at(k));
          hopAlong(token, cells, durationMs, true);
        }
      },
      onJump: () => undefined,
      onIdle: () => undefined,
    },
    { start: () => (running = true), stop: () => (running = false) },
    {
      factor: () => (turnSeat !== null && turnSeat !== ME ? OTHERS_FACTOR : 1),
      frame: (dt) => cam.step(dt),
    },
  );
  const run = (): number => {
    let t = 0;
    while (running && t < 20_000) {
      q.tick(16);
      t += 16;
    }
    return t;
  };
  return { q, cam, durations, run, token };
}

afterEach(() => finishMotion());

describe('a turn as one composition (#88 decision 3)', () => {
  it('own 7-cell move with a purchase: 2.8–3.2 s, one zoom in, one zoom out', () => {
    const h = harness();
    h.q.push(1, [...turn(ME, 7, true), ev('TURN_STARTED', { seat: 1, turnId: 2 })]);
    const ms = h.run();
    expect(ms).toBeGreaterThanOrEqual(2800);
    expect(ms).toBeLessThanOrEqual(3200);
    expect([h.cam.zoomIns, h.cam.zoomOuts]).toEqual([1, 1]);
    expect(h.token.x).toBe(140);
    expect(liveTweens()).toBe(0);
  });

  it("others' turn: ×0.7 and the camera never zooms", () => {
    const h = harness();
    h.q.push(1, turn(1, 5, false));
    h.run();
    expect(h.cam.zoomIns).toBe(0);
    expect(h.durations.find(([type]) => type === 'DICE_ROLLED')?.[1]).toBe(630);
  });

  it('the camera keeps the hopping token near the frame centre at zoom', () => {
    const h = harness();
    h.q.push(1, turn(ME, 7, false));
    let worst = 0;
    for (let t = 0; t < 4000; t += 16) {
      h.q.tick(16);
      const { x, zoom } = h.cam.look;
      if (zoom > 1.5) worst = Math.max(worst, Math.abs(h.token.x - x) * zoom);
    }
    // 0.35 of the half viewport (motion-engine-requirements item 1): 0.35 × 300 px.
    expect(worst).toBeLessThan(0.35 * 300);
  });
});
