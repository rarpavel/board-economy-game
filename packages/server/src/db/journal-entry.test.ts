import { describe, expect, it } from 'vitest';
import { assertIntegerJson, toJournalEntry } from './journal-entry.ts';

const id = '00000000-0000-4000-8000-000000000001';

describe('stored journal rows (#62)', () => {
  it('a player row becomes a journal entry; null actor is the system', () => {
    expect(
      toJournalEntry({
        seq: 3,
        actor: 1,
        clientActionId: id,
        action: { type: 'ROLL', seq: 3, by: 1, dice: [1, 2] },
      }),
    ).toEqual({
      seq: 3,
      actor: 1,
      clientActionId: id,
      action: { type: 'ROLL', seq: 3, by: 1, dice: [1, 2] },
    });
    expect(
      toJournalEntry({
        seq: 1,
        actor: null,
        clientActionId: null,
        action: { type: 'SYS_START', seq: 1, by: 'system' },
      }),
    ).toEqual({ seq: 1, actor: 'system', action: { type: 'SYS_START', seq: 1, by: 'system' } });
  });

  it.each([
    [
      'unknown type',
      { seq: 1, actor: null, clientActionId: null, action: { type: 'X', seq: 1, by: 'system' } },
    ],
    [
      'seq mismatch',
      {
        seq: 2,
        actor: null,
        clientActionId: null,
        action: { type: 'SYS_START', seq: 1, by: 'system' },
      },
    ],
    [
      'actor mismatch',
      { seq: 1, actor: 0, clientActionId: null, action: { type: 'ROLL', seq: 1, by: 1 } },
    ],
    [
      'bad seat',
      { seq: 1, actor: 7, clientActionId: null, action: { type: 'ROLL', seq: 1, by: 7 } },
    ],
  ])('rejects a row with %s', (_, row) => {
    expect(() => toJournalEntry(row)).toThrow();
  });

  it('integer-only JSON (D1)', () => {
    expect(() => assertIntegerJson({ a: [1, { b: -3 }], c: 'x', d: null, e: true })).not.toThrow();
    expect(() => assertIntegerJson({ a: [1, { b: 0.5 }] })).toThrow('$.a[1].b');
    expect(() => assertIntegerJson(Number.NaN)).toThrow();
  });
});
