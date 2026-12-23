/** Spec §25 З7: `leagueSkip` keeps why the match did not count for the league; `league` points replace it. */
import { describe, expect, it } from 'vitest';
import { applyMessage, emptySession } from './session.ts';

describe('league skip reason', () => {
  it('none until the room sends it, then the reason; points clear it', () => {
    const s = emptySession('m1');
    expect(s.leagueSkip).toBeNull();
    const skipped = applyMessage(s, { type: 'leagueSkip', why: 'device' });
    expect(skipped.leagueSkip).toBe('device');
    expect(applyMessage(skipped, { type: 'league', points: 1 }).leagueSkip).toBeNull();
  });
});
