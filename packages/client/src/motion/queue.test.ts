import { afterEach, describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import type { PlayedEvent } from '../events/eventQueue.ts';
import { finishMotion, liveTweens } from './clock.ts';
import { hopAlong, type Movable, type Point } from './hop.ts';
import { MotionQueue } from './queue.ts';
import { LANDING_MS, OTHERS_FACTOR, hopTotal } from './timing.ts';

/** Cell i sits at (10·i, 0): a straight path is enough to check timing and landing. */
const at = (cell: number): Point => ({ x: 10 * cell, y: 0 });
const turn = (seat: number): WireEvent => ({ type: 'TURN_STARTED', payload: { seat, turnId: 1 } });
const dice = (seat: number): WireEvent => ({
  type: 'DICE_ROLLED',
  payload: { seat, dice: [3, 4] },
});
const moved = (seat: number, from: number, steps: number): WireEvent => ({
  type: 'MOVED',
  payload: { seat, from, to: from + steps, steps },
});

function harness(others = false) {
  const token: Movable = { x: 0, y: 0, scale: { x: 1, y: 1 } };
  const played: PlayedEvent[] = [];
  const driver = { running: false, starts: 0, stops: 0 };
  let turnSeat: number | null = null;
  const q = new MotionQueue(
    {
      onPlay: (p) => {
        played.push(p);
        const e = p.event;
        if (e.type === 'TURN_STARTED') turnSeat = e.payload.seat;
        if (e.type === 'MOVED') {
          const cells = Array.from({ length: e.payload.steps + 1 }, (_, k) =>
            at(e.payload.from + k),
          );
          hopAlong(token, cells, p.durationMs, true);
        }
      },
      onJump: () => undefined,
      onIdle: () => undefined,
    },
    {
      start: () => {
        driver.running = true;
        driver.starts++;
      },
      stop: () => {
        driver.running = false;
        driver.stops++;
      },
    },
    { factor: () => (others && turnSeat !== 0 ? OTHERS_FACTOR : 1) },
  );
  /** Plays frames of 16 ms while the driver runs, up to `ms`; returns the time it ran. */
  const run = (ms: number): number => {
    let t = 0;
    while (driver.running && t < ms) {
      q.tick(16);
      t += 16;
    }
    return t;
  };
  return { q, token, played, driver, run };
}

afterEach(() => finishMotion());

describe('motion queue (#88)', () => {
  it('wakes the frame source on events and stops it when idle, with no tween left', () => {
    const h = harness();
    h.q.push(1, [turn(0), dice(0), moved(0, 0, 7)]);
    expect(h.driver.running).toBe(true);
    const ran = h.run(10_000);
    // Dice 900 + hop 1120 + landing squash 260.
    expect(ran).toBeGreaterThanOrEqual(900 + hopTotal(7, 'normal') + LANDING_MS);
    expect(ran).toBeLessThan(900 + hopTotal(7, 'normal') + LANDING_MS + 50);
    expect(h.driver).toMatchObject({ running: false, starts: 1, stops: 1 });
    expect(h.token).toMatchObject({ x: 70, y: 0, scale: { x: 1, y: 1 } });
    expect(liveTweens()).toBe(0);
    expect(h.q.isIdle).toBe(true);
  });

  it('the token rises between cells and lands on each one', () => {
    const h = harness();
    h.q.push(1, [moved(0, 0, 4)]);
    const leg = hopTotal(4, 'normal') / 4;
    let minY = 0;
    let t = 0;
    while (t < leg) {
      h.q.tick(4);
      t += 4;
      minY = Math.min(minY, h.token.y);
    }
    expect(minY).toBeLessThan(-5);
    h.run(10_000);
    expect(h.token.x).toBe(40);
  });

  it("others' turns play ×0.7", () => {
    const h = harness(true);
    h.q.push(1, [turn(1), dice(1), moved(1, 0, 7)]);
    h.run(10_000);
    expect(h.played.map((p) => [p.event.type, p.durationMs])).toEqual([
      ['TURN_STARTED', 0],
      ['DICE_ROLLED', 630],
      ['MOVED', Math.round(hopTotal(7, 'normal') * OTHERS_FACTOR)],
    ]);
    const own = harness(true);
    own.q.push(1, [turn(0), dice(0)]);
    own.run(10_000);
    expect(own.played.at(-1)?.durationMs).toBe(900);
  });

  it('skip lands on the final state at once; a later event plays normally', () => {
    const h = harness();
    h.q.push(1, [turn(0), moved(0, 0, 5), turn(1), dice(1), moved(1, 5, 3)]);
    h.run(300);
    expect(h.token.x).toBeGreaterThan(0);
    expect(h.token.x).toBeLessThan(50);
    h.q.skip();
    // Final state within one frame, far under the 600 ms of #88 decision 5.
    expect(h.token.x).toBe(80);
    h.run(32);
    expect(h.q.isIdle).toBe(true);
    expect(liveTweens()).toBe(0);
    expect(h.driver.running).toBe(false);

    h.q.push(2, [moved(0, 8, 2)]);
    expect(h.driver.running).toBe(true);
    h.q.tick(16);
    expect(h.played.at(-1)?.durationMs).toBe(hopTotal(2, 'normal'));
    expect(h.token.x).toBeLessThan(100);
    h.run(10_000);
    expect(h.token.x).toBe(100);
  });

  it('catch-up stays: more than one turn behind plays ×2', () => {
    const h = harness();
    h.q.push(1, [dice(0), turn(1), dice(1), turn(2), dice(2)]);
    h.q.tick(16);
    expect(h.played[0]?.durationMs).toBe(450);
  });

  it('reset finishes running motion and drops the queue', () => {
    const h = harness();
    h.q.push(1, [moved(0, 0, 6), dice(0)]);
    h.run(200);
    h.q.reset();
    expect(h.token.x).toBe(60);
    expect(liveTweens()).toBe(0);
  });

  it('a zero-length hop puts the token on its cell', () => {
    const token: Movable = { x: 5, y: 5, scale: { x: 1, y: 1 } };
    const p = hopAlong(token, [at(0), at(3)], 0, true);
    expect(token).toMatchObject({ x: 30, y: 0 });
    expect(p.active).toBe(false);
  });
});
