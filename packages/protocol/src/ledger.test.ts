/** #96: the hint message and the hints join option (additive: PROTOCOL_VERSION stays). */
import { describe, expect, it } from 'vitest';
import {
  CreateMatchOptions,
  JoinByCodeOptions,
  LEDGER_CONCEPTS,
  PROTOCOL_VERSION,
  ServerMessage,
} from './index.ts';

const ok = (m: unknown): boolean => ServerMessage.safeParse(m).success;

describe('hint message', () => {
  it('has the 16 concepts of texts-v1 §3', () => {
    expect(LEDGER_CONCEPTS).toHaveLength(16);
    expect(LEDGER_CONCEPTS[0]).toBe('L01');
    expect(LEDGER_CONCEPTS[15]).toBe('L16');
  });

  it('accepts each concept with its own params only', () => {
    expect(ok({ type: 'hint', concept: 'L05', params: {} })).toBe(true);
    expect(ok({ type: 'hint', concept: 'L03', params: { side: 'payer' } })).toBe(true);
    expect(ok({ type: 'hint', concept: 'L03', params: {} })).toBe(false);
    expect(
      ok({
        type: 'hint',
        concept: 'L04',
        params: { button: { kind: 'cash', target: 2, cell: 6, amount: 120 } },
      }),
    ).toBe(true);
    expect(
      ok({
        type: 'hint',
        concept: 'L04',
        params: { button: { kind: 'swap', target: 1, cell: 6, give: 3 } },
      }),
    ).toBe(true);
    expect(ok({ type: 'hint', concept: 'L04', params: { button: null } })).toBe(true);
    expect(ok({ type: 'hint', concept: 'L06', params: { button: { cell: 6 } } })).toBe(true);
    expect(ok({ type: 'hint', concept: 'L07', params: { n: 2 } })).toBe(true);
    expect(ok({ type: 'hint', concept: 'L08', params: { cell: 1, amount: 30 } })).toBe(true);
    expect(ok({ type: 'hint', concept: 'L14', params: { role: 'builder', amount: 20 } })).toBe(
      true,
    );
    expect(
      ok({ type: 'hint', concept: 'L14', params: { role: 'financier', amount: 10, redeem: true } }),
    ).toBe(true);
    // Another concept's params, extra keys, fractional money, unknown concept.
    expect(ok({ type: 'hint', concept: 'L05', params: { n: 1 } })).toBe(false);
    expect(ok({ type: 'hint', concept: 'L08', params: { cell: 1, amount: 1.5 } })).toBe(false);
    expect(ok({ type: 'hint', concept: 'L17', params: {} })).toBe(false);
    expect(ok({ type: 'hint', concept: 'L05', params: {}, x: 1 })).toBe(false);
  });
});

describe('hints join option', () => {
  it('is optional on create and join by code', () => {
    const v = PROTOCOL_VERSION;
    expect(
      CreateMatchOptions.safeParse({ protocolVersion: v, seats: 2, hints: false }).success,
    ).toBe(true);
    expect(CreateMatchOptions.safeParse({ protocolVersion: v, seats: 2 }).success).toBe(true);
    expect(
      JoinByCodeOptions.safeParse({ protocolVersion: v, code: 'ABCDEF', hints: true }).success,
    ).toBe(true);
    expect(
      CreateMatchOptions.safeParse({ protocolVersion: v, seats: 2, hints: 'no' }).success,
    ).toBe(false);
  });
});
