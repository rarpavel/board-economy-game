/** Issue 115 decision 7: the `league` message keeps this seat's points for the results line «Ліга: +N». */
import { describe, expect, it } from 'vitest';
import { applyMessage, emptySession } from './session.ts';

describe('league points', () => {
  it('none until the room sends them, then the seat’s points', () => {
    const s = emptySession('m1');
    expect(s.leaguePoints).toBeNull();
    expect(applyMessage(s, { type: 'league', points: 2 }).leaguePoints).toBe(2);
  });
});
