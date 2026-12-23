/**
 * Scenario audit r2 group 3 M-1: after a reload the journal stayed empty when a live event came before the skin: the
 * first history counted as already shown.
 */
import { describe, expect, it } from 'vitest';
import { historyFrom } from './historyJournal.ts';

describe('historyFrom', () => {
  it('a fresh screen writes the whole first history, even after live events', () => {
    expect(historyFrom(false, null)).toBeNull();
    expect(historyFrom(false, 812)).toBeNull();
  });
  it('a screen kept since an earlier history writes only what came after its last played event', () => {
    expect(historyFrom(true, 812)).toBe(812);
  });
});
