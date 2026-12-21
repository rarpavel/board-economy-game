import { afterEach, describe, expect, it } from 'vitest';
import { ProjectedEvent } from '@rollisle/protocol';
import type { WireEvent } from '@rollisle/protocol';
import type { GameEvent } from '../events/eventQueue.ts';
import { advanceMotion, finishMotion, liveTweens } from './clock.ts';
import { dropTotal, durationMs, isCardMove } from './durations.ts';
import { stopMotionOf } from './hop.ts';
import { leapArc, leapLift, leapTo, type Leaper } from './leap.ts';
import { MotionQueue } from './queue.ts';
import {
  DROP_MS,
  DROP_STAGGER_MS,
  FADE_MS,
  LEAP_LIFT,
  LEAP_MS,
  LEAP_RISE,
  hopTotal,
  type MotionMode,
} from './timing.ts';

const parse = (e: WireEvent): GameEvent => ProjectedEvent.parse(e);
const moved = (seat: number, steps: number): GameEvent =>
  parse({ type: 'MOVED', payload: { seat, from: 0, to: steps, steps } });
const resolved = (seat: number): GameEvent =>
  parse({ type: 'CARD_RESOLVED', payload: { seat, card: '3', option: null } });
const rolled = parse({ type: 'DICE_ROLLED', payload: { seat: 0, dice: [3, 4] } });
const jailed = parse({ type: 'JAILED', payload: { seat: 0 } });
/** The motion clock takes at most MAX_FRAME_MS a frame. */
const advance = (ms: number): void => {
  for (let left = ms; left > 0; left -= 20) advanceMotion(Math.min(20, left));
};
const token = (): Leaper => ({ x: 0, y: 0, alpha: 1, scale: { x: 1, y: 1 } });

afterEach(() => finishMotion());

describe('leap arc (island plan I-M7)', () => {
  it('starts and ends on the ground and tops out at LEAP_RISE', () => {
    expect(leapArc(0)).toBe(0);
    expect(leapArc(1)).toBe(0);
    expect(leapArc(LEAP_RISE)).toBe(1);
    expect(leapArc(LEAP_RISE / 2)).toBeGreaterThan(0.5);
  });

  it('goes higher the farther it flies', () => {
    const a = { x: 0, y: 0 };
    expect(leapLift(a, a)).toBe(LEAP_LIFT);
    expect(leapLift(a, { x: 300, y: 0 })).toBeGreaterThan(leapLift(a, { x: 100, y: 0 }));
  });
});

describe('leapTo', () => {
  it('flies over the straight line and lands on the cell with scale 1', () => {
    const t = token();
    leapTo(t, { x: 0, y: 100 }, { x: 200, y: 100 }, 600, 50);
    advance(600 * LEAP_RISE);
    expect(t.x).toBeCloseTo(200 * LEAP_RISE, 0);
    expect(t.y).toBeCloseTo(50, 0);
    finishMotion();
    expect(t).toMatchObject({ x: 200, y: 100, scale: { x: 1, y: 1 } });
    expect(liveTweens()).toBe(0);
  });

  it('no time: on the cell at once, no tween', () => {
    const t = token();
    leapTo(t, { x: 0, y: 0 }, { x: 50, y: 20 }, 0, 40);
    expect(t).toMatchObject({ x: 50, y: 20, alpha: 1 });
    expect(liveTweens()).toBe(0);
  });

  it('with a delay the token waits hidden over its spot, then drops in', () => {
    const t = token();
    leapTo(t, { x: 10, y: 0 }, { x: 10, y: 70 }, 300, 0, true, 200);
    expect(t.alpha).toBe(0);
    expect(t.y).toBe(0);
    advance(250);
    expect(t.alpha).toBe(1);
    expect(t.y).toBeGreaterThan(0);
    expect(t.y).toBeLessThan(70);
    finishMotion();
    expect(t).toMatchObject({ x: 10, y: 70, alpha: 1 });
  });

  it('a later placement cuts it short (stopMotionOf)', () => {
    const t = token();
    leapTo(t, { x: 0, y: 0 }, { x: 100, y: 0 }, 600, 40);
    advance(100);
    stopMotionOf(t);
    expect(liveTweens()).toBe(0);
    expect(t.scale).toMatchObject({ x: 1, y: 1 });
  });
});

describe('queue slots of island events (I-M7)', () => {
  it('a move right after its card leaps in LEAP_MS; a move by the dice keeps hopTotal', () => {
    for (const mode of ['normal', 'fast', 'reduced', 'none'] as MotionMode[]) {
      expect(durationMs(moved(0, 17), mode, resolved(0))).toBe(LEAP_MS[mode]);
      expect(durationMs(moved(0, 7), mode, rolled)).toBe(durationMs(moved(0, 7), mode));
      expect(durationMs(jailed, mode)).toBe(LEAP_MS[mode]);
    }
    expect(durationMs(moved(0, 7), 'normal', rolled)).toBe(hopTotal(7, 'normal'));
    expect(LEAP_MS.reduced).toBe(FADE_MS);
  });

  it('a card move is the same seat right after CARD_RESOLVED', () => {
    expect(isCardMove(resolved(1), moved(1, 3))).toBe(true);
    expect(isCardMove(resolved(2), moved(1, 3))).toBe(false);
    expect(isCardMove(rolled, moved(0, 3))).toBe(false);
    expect(isCardMove(null, moved(0, 3))).toBe(false);
  });

  it('tokens drop in turn at the start: one drop plus the stagger', () => {
    expect(dropTotal(4, 'normal')).toBe(DROP_MS + 3 * DROP_STAGGER_MS);
    expect(dropTotal(4, 'fast')).toBe(Math.round((DROP_MS + 3 * DROP_STAGGER_MS) / 2));
    expect(dropTotal(4, 'reduced')).toBe(FADE_MS);
    expect(dropTotal(4, 'none')).toBe(0);
    const roles = parse({
      type: 'ROLES_RESOLVED',
      payload: { roles: ['traveler', null, 'logist'] },
    });
    expect(durationMs(roles, 'normal')).toBe(dropTotal(2, 'normal'));
  });

  it('the motion queue gives a card move its leap slot', () => {
    const slots: [string, number][] = [];
    const q = new MotionQueue(
      {
        onPlay: ({ event: e, durationMs: ms }) => slots.push([e.type, ms]),
        onJump: () => undefined,
        onIdle: () => undefined,
      },
      { start: () => undefined, stop: () => undefined },
    );
    q.push(1, [
      { type: 'CARD_DRAWN', payload: { seat: 0, card: '3' } },
      { type: 'CARD_RESOLVED', payload: { seat: 0, card: '3', option: null } },
      { type: 'MOVED', payload: { seat: 0, from: 0, to: 17, steps: 17 } },
    ]);
    for (let i = 0; i < 200 && slots.length < 3; i++) q.tick(50);
    expect(slots.at(-1)).toEqual(['MOVED', LEAP_MS.normal]);
  });
});
