import { afterEach, describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import { ProjectedEvent } from '@rollisle/protocol';
import type { GameEvent } from '../events/eventQueue.ts';
import { finishMotion, liveTweens } from './clock.ts';
import { durationMs } from './durations.ts';
import { hopAlong, type Movable } from './hop.ts';
import { MotionQueue } from './queue.ts';
import { FADE_MS, TIMING, hopTotal, type MotionMode } from './timing.ts';

const parse = (e: WireEvent): GameEvent => ProjectedEvent.parse(e);
const dice = parse({ type: 'DICE_ROLLED', payload: { seat: 0, dice: [3, 4] } });
const moved = (steps: number): GameEvent =>
  parse({ type: 'MOVED', payload: { seat: 0, from: 0, to: steps, steps } });
const bought = parse({ type: 'PROPERTY_BOUGHT', payload: { seat: 0, cell: 3, price: 100 } });
const rent = parse({
  type: 'MONEY',
  payload: { from: 0, to: 1, amount: 40, cause: 'rent' },
});

afterEach(() => finishMotion());

describe('queue slots per animation mode (#89)', () => {
  it('fast = table T.fast and hopTotal fast (prototype wins over UX ×0.5)', () => {
    expect(durationMs(dice, 'fast')).toBe(TIMING.fast.dice);
    expect(durationMs(bought, 'fast')).toBe(TIMING.fast.buy);
    expect(durationMs(rent, 'fast')).toBe(TIMING.fast.rent);
    for (let n = 1; n <= 12; n++) expect(durationMs(moved(n), 'fast')).toBe(hopTotal(n, 'fast'));
    expect(TIMING.fast.k).toBe(0.4);
  });

  it('reduced: 200 ms fades and no hops; none: nothing', () => {
    expect(durationMs(dice, 'reduced')).toBe(200);
    expect(durationMs(moved(7), 'reduced')).toBe(FADE_MS);
    for (const e of [dice, moved(7), bought, rent]) expect(durationMs(e, 'none')).toBe(0);
  });

  it.each(['none'] as MotionMode[])(
    '%s: a move makes no position tween, the token is on its cell at once',
    (mode) => {
      const token: Movable = { x: 0, y: 0, scale: { x: 1, y: 1 } };
      const q = new MotionQueue(
        {
          onPlay: ({ event: e, durationMs: ms }) => {
            if (e.type === 'MOVED')
              hopAlong(
                token,
                [
                  { x: 0, y: 0 },
                  { x: 70, y: 0 },
                ],
                ms,
                true,
              );
          },
          onJump: () => undefined,
          onIdle: () => undefined,
        },
        { start: () => undefined, stop: () => undefined },
        { mode },
      );
      q.push(1, [{ type: 'MOVED', payload: { seat: 0, from: 0, to: 7, steps: 7 } }]);
      q.tick(16);
      expect(token.x).toBe(70);
      expect(liveTweens()).toBe(0);
    },
  );
});
