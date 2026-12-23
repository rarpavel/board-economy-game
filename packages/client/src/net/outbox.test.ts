import { describe, expect, it } from 'vitest';
import { ActionOutbox, OUTBOX_MS } from './outbox.ts';

const roll = { type: 'ROLL' } as const;

describe('action outbox (network audit r1 L4)', () => {
  it('sends again an unanswered action of the seat, made on the same state, while young', () => {
    const box = new ActionOutbox();
    box.add({ id: 'a', seat: 1, action: roll, at: 0, seq: 7 });
    box.add({ id: 'b', seat: 1, action: roll, at: 5_000, seq: 7 });
    box.settle('b');
    expect(box.due(1, 7, 10_000).map((e) => e.id)).toEqual(['a']);
    // Once is enough: the entries are gone.
    expect(box.due(1, 7, 10_000)).toEqual([]);
  });

  it('drops an action of another seat, of an older state, or too old', () => {
    const at = (box: ActionOutbox, seat: number, seq: number, t: number): string[] =>
      box.due(seat, seq, t).map((e) => e.id);
    const fill = (): ActionOutbox => {
      const box = new ActionOutbox();
      box.add({ id: 'a', seat: 1, action: roll, at: 0, seq: 7 });
      return box;
    };
    expect(at(fill(), 2, 7, 1)).toEqual([]);
    expect(at(fill(), 1, 8, 1)).toEqual([]);
    expect(at(fill(), 1, 7, OUTBOX_MS)).toEqual(['a']);
    expect(at(fill(), 1, 7, OUTBOX_MS + 1)).toEqual([]);
  });

  it('clear forgets everything', () => {
    const box = new ActionOutbox();
    box.add({ id: 'a', seat: 0, action: roll, at: 0, seq: 1 });
    box.clear();
    expect(box.due(0, 1, 1)).toEqual([]);
  });
});
