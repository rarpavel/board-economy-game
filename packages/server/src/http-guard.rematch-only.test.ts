/** Scenario audit r3 g1 M-4 (З211): a late code join is told whether a friend can still call them in. */
import { describe, expect, it } from 'vitest';
import { matchStarted } from './http-guard.ts';

describe('matchStarted', () => {
  it('keeps the old answer while a bot seat can be taken', () => {
    expect(matchStarted().code).toBe(409);
    expect(matchStarted().message).toBe('match started');
    expect(matchStarted(true).message).toBe('match started');
  });

  it('says «rematch only» when no seat can be taken', () => {
    const e = matchStarted(false);
    expect(e.code).toBe(409);
    expect(e.message).toBe('match started, rematch only');
  });
});
