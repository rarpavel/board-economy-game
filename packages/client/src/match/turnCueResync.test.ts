import { describe, expect, it } from 'vitest';

import { NO_TURN_CUE, resyncTurnCue } from './turnCue.ts';

describe('resyncTurnCue', () => {
  it('clears «думає…» when no turn is in play', () => {
    const cue = { own: 2, other: 1 };
    expect(resyncTurnCue(cue, null, 0)).toEqual({ own: 2, other: null });
    expect(resyncTurnCue(NO_TURN_CUE, null, 0)).toBe(NO_TURN_CUE);
  });

  it('shows the banner once when a jump lands on my turn', () => {
    const cue = { own: 1, other: 2 };
    expect(resyncTurnCue(cue, 0, 0)).toEqual({ own: 2, other: null });
  });

  it('does not repeat the banner when it is still my turn', () => {
    const cue = { own: 1, other: null };
    expect(resyncTurnCue(cue, 0, 0)).toBe(cue);
  });

  it('moves «думає…» to the seat whose turn it is now', () => {
    expect(resyncTurnCue({ own: 0, other: 1 }, 3, 0)).toEqual({ own: 0, other: 3 });
    const same = { own: 0, other: 3 };
    expect(resyncTurnCue(same, 3, 0)).toBe(same);
  });

  it('a spectator never gets the banner', () => {
    expect(resyncTurnCue(NO_TURN_CUE, 0, null)).toEqual({ own: 0, other: 0 });
  });
});
