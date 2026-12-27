import { afterEach, describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import { finishMotion } from './clock.ts';
import { hopAlong, type Movable } from './hop.ts';
import { MotionQueue } from './queue.ts';

const turn: WireEvent = { type: 'TURN_STARTED', payload: { seat: 0, turnId: 1 } };

afterEach(() => finishMotion());

describe('motion queue: events settled while motion still runs (re-audit r6 i3 M1)', () => {
  it('reports the events settled once onIdle ran, though a tween it started still moves', () => {
    const camera: Movable = { x: 0, y: 0, scale: { x: 1, y: 1 } };
    let idles = 0;
    let running = false;
    const q = new MotionQueue(
      {
        onPlay: () => undefined,
        onJump: () => undefined,
        onIdle: () => {
          idles++;
          // Like settle() easing the camera to the overview after the last event.
          hopAlong(camera, [camera, { x: 100, y: 0 }], 800, false);
        },
      },
      {
        start: () => {
          running = true;
        },
        stop: () => {
          running = false;
        },
      },
    );
    expect(q.eventsSettled).toBe(true);
    q.push(1, [turn]);
    expect(q.eventsSettled).toBe(false);
    let t = 0;
    while (idles === 0 && t < 5_000) {
      q.tick(16);
      t += 16;
    }
    expect(idles).toBe(1);
    // The camera still moves: the queue is not idle, yet nothing will call onIdle again.
    expect(running).toBe(true);
    expect(q.isIdle).toBe(false);
    expect(q.eventsSettled).toBe(true);
    while (running && t < 10_000) {
      q.tick(16);
      t += 16;
    }
    expect(idles).toBe(1);
    expect(q.isIdle).toBe(true);
    expect(q.eventsSettled).toBe(true);
  });
});
