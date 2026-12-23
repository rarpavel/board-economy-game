/**
 * Scenario audit r2 group 3 M-1: after a reload the journal stayed empty when a live event came before the skin: the
 * first history counted as already shown. And a screen started from the waiting room must not get its live lines
 * twice when a drop brings a history.
 */
import { describe, expect, it } from 'vitest';
import { olderBatches, type HistoryBatch } from './historyJournal.ts';

const batches: HistoryBatch[] = [10, 20, 30, 40].map((seq) => ({ seq, events: [] }));
const seqs = (b: readonly HistoryBatch[]): number[] => b.map((x) => x.seq);

describe('olderBatches', () => {
  it('a reload whose live events came first: the whole history goes under them', () => {
    // First state at 40 (= the history's seq), a live event at 41 played before the skin.
    expect(seqs(olderBatches(batches, 40, 41))).toEqual([10, 20, 30, 40]);
  });
  it('a screen started from the waiting room: only what it never played', () => {
    // First state at 10, live events played up to 30, then a drop: 40 comes as newer, 20 and 30 are there.
    expect(seqs(olderBatches(batches, 10, 30))).toEqual([10]);
  });
  it('nothing played yet, or a history already written: none under', () => {
    expect(olderBatches(batches, 40, null)).toEqual([]);
    expect(olderBatches(batches, null, 30)).toEqual([]);
  });
});
