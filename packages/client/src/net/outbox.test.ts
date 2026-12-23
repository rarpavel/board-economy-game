import { describe, expect, it } from 'vitest';
import { ActionOutbox, OUTBOX_MS } from './outbox.ts';

const roll = { type: 'ROLL' } as const;

describe('action outbox (network audit r1 L4)', () => {
  it('keeps an unanswered action for its seat while young; an answer or age drops it', () => {
    const box = new ActionOutbox();
    box.add({ id: 'a', seat: 1, action: roll, at: 0 });
    box.add({ id: 'b', seat: 1, action: roll, at: 5_000 });
    box.add({ id: 'c', seat: 2, action: roll, at: 5_000 });
    box.settle('b');
    expect(box.due(1, 10_000).map((e) => e.id)).toEqual(['a']);
    // Another seat's entry (a rematch, another room) is dropped, not sent.
    expect(box.due(2, 10_000)).toEqual([]);
    expect(box.due(1, OUTBOX_MS + 1)).toEqual([]);
  });

  it('clear forgets everything', () => {
    const box = new ActionOutbox();
    box.add({ id: 'a', seat: 0, action: roll, at: 0 });
    box.clear();
    expect(box.due(0, 1)).toEqual([]);
  });
});
