import type { Money } from './types/config.ts';

/** Money is an integer (AGENTS.md: no floats in engine arithmetic). */
export function isMoney(x: unknown): x is Money {
  return typeof x === 'number' && Number.isSafeInteger(x);
}

/** A balance: integer and not negative. */
export function isBalance(x: unknown): x is Money {
  return isMoney(x) && x >= 0;
}
