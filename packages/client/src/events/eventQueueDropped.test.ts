import { describe, expect, it } from 'vitest';
import type { WireEvent } from '@rollisle/protocol';
import { EventQueue, type DroppedEvent } from './eventQueue.ts';

const turn = (seat: number, turnId: number): WireEvent => ({
  type: 'TURN_STARTED',
  payload: { seat, turnId },
});
const dice = (seat: number): WireEvent => ({
  type: 'DICE_ROLLED',
  payload: { seat, dice: [3, 4] },
});

// UI re-audit r9 M2 (spec §25 З426): the screen writes the journal lines of what a jump skipped.
describe('a jump hands over the events it dropped', () => {
  it('in order, with their seq, and nothing is played', () => {
    const got: (readonly DroppedEvent[])[] = [];
    let played = 0;
    const q = new EventQueue({
      onPlay: () => (played += 1),
      onJump: (dropped) => got.push(dropped),
      onIdle: () => {},
    });
    q.push(4, [dice(0), turn(1, 2), dice(1)]);
    q.push(5, [turn(2, 3), dice(2), turn(0, 4)]);
    q.update(0);
    expect(played).toBe(0);
    expect(got).toHaveLength(1);
    expect(got[0]?.map((d) => [d.seq, d.event.type])).toEqual([
      [4, 'DICE_ROLLED'],
      [4, 'TURN_STARTED'],
      [4, 'DICE_ROLLED'],
      [5, 'TURN_STARTED'],
      [5, 'DICE_ROLLED'],
      [5, 'TURN_STARTED'],
    ]);
  });
});
