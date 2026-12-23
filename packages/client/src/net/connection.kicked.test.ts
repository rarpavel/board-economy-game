/** D275 (scenario audit r1 M-7): a removed player's code join reads as «Тебе прибрали з кімнати». */
import { describe, expect, it } from 'vitest';
import { joinFailure } from './connection.ts';

describe('join refusals', () => {
  it('403 «kicked» is the kicked notice; other 403s are unchanged', () => {
    expect(joinFailure({ code: 403, message: 'kicked' })).toBe('kicked');
    expect(joinFailure({ code: 403, message: 'room is full' })).toBe('roomFull');
    expect(joinFailure({ code: 403, message: 'room unavailable' })).toBe('roomGone');
  });
});
