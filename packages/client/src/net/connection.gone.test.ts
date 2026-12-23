/** Scenario audit r1 H-3: the server's 410 «room gone» reads as a gone room. */
import { describe, expect, it } from 'vitest';
import { joinFailure } from './connection.ts';

describe('join refusals', () => {
  it('410 «room gone» is a gone room, not a wrong code', () => {
    expect(joinFailure({ code: 410, message: 'room gone' })).toBe('roomGone');
  });
});
