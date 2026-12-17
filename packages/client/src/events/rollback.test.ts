import { describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import { EventQueue } from './eventQueue.ts';

const dice = (seat: number): WireEvent => ({
  type: 'DICE_ROLLED',
  payload: { seat, dice: [1, 2] },
});

describe('server restore rollback (#64, D167)', () => {
  it('after a reset, events of a lower seq than seen before play', () => {
    const q = new EventQueue({
      onPlay: () => undefined,
      onJump: () => undefined,
      onIdle: () => undefined,
    });
    q.push(7, [dice(0)]);
    q.push(8, [dice(1)]);
    // The server came back at seq 6: the queued 7 and 8 never happened; the next action is seq 7 again.
    q.reset();
    expect(q.pending).toBe(0);
    q.push(7, [dice(2)]);
    expect(q.pending).toBe(1);
  });
});
