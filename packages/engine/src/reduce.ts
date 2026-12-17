import type { Reducer, RejectCode, Result } from './types/result.ts';

/** Constructors for results; a rejection carries no state, so the caller keeps the old one (§0). */
export function reject(error: RejectCode): Result {
  return { ok: false, error };
}

/**
 * The reducer (engine-draft v9 §0). Stub until the rule modules land (#17+): every action is rejected with
 * WRONG_PHASE, which changes nothing.
 */
export const reduce: Reducer = () => reject('WRONG_PHASE');
