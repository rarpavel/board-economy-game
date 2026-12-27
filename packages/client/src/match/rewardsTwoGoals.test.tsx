// @vitest-environment jsdom
/**
 * Retention audit r2 L2 (spec §25 З423): a match that finished two weekly goals names both on the results, not one.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalsView } from '../net/goals.ts';
import {
  finishedGoals,
  REWARDS_RECHECK_MS,
  useMatchRewards,
  type MatchRewards,
  type RewardsLoader,
} from './rewards.ts';

const view = (auc: number, infra: boolean, matches: number): GoalsView => ({
  goals: [
    { slot: 0, id: 'W05', group: 'game', target: 1, progress: auc, done: auc >= 1 },
    { slot: 1, id: 'W04', group: 'game', target: 1, progress: infra ? 1 : 0, done: infra },
    { slot: 2, id: 'W01', group: 'game', target: 3, progress: matches, done: matches >= 3 },
  ],
  canReplace: false,
  resetsAt: '2026-12-28T00:00:00Z',
});

describe('finishedGoals', () => {
  it('lists every goal the match finished, and none that only grew', () => {
    expect(finishedGoals(view(0, false, 1), view(1, true, 2)).map((g) => g.id)).toEqual([
      'W05',
      'W04',
    ]);
    expect(finishedGoals(view(0, false, 1), view(0, false, 2))).toEqual([]);
    expect(finishedGoals(null, view(1, true, 2))).toEqual([]);
  });
});

describe('useMatchRewards with two goals finished', () => {
  let host: HTMLDivElement;
  let root: Root;
  let seen: MatchRewards | null = null;
  function Probe({ load }: { load: RewardsLoader }) {
    seen = useMatchRewards(true, load);
    return null;
  }
  beforeEach(() => {
    vi.useFakeTimers();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    seen = null;
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const progress = (xpTotal: number) => ({
    view: { level: 2, stars: 0, xp: 10, next: 300 },
    xpTotal,
  });

  it('keeps one row and names the second finished goal', async () => {
    const load = vi
      .fn<RewardsLoader>()
      .mockResolvedValueOnce({ progress: progress(100), goals: view(0, false, 0) })
      .mockResolvedValue({ progress: progress(340), goals: view(1, true, 1) });
    await act(async () => root.render(<Probe load={load} />));
    expect(seen?.alsoDone).toBeUndefined();
    await act(async () => vi.advanceTimersByTimeAsync(REWARDS_RECHECK_MS[0] ?? 0));
    expect(seen?.goal?.id).toBe('W05');
    expect(seen?.alsoDone?.id).toBe('W04');
  });

  it('has no second row when one goal finished', async () => {
    const load = vi
      .fn<RewardsLoader>()
      .mockResolvedValueOnce({ progress: progress(100), goals: view(0, false, 0) })
      .mockResolvedValue({ progress: progress(340), goals: view(0, true, 1) });
    await act(async () => root.render(<Probe load={load} />));
    await act(async () => vi.advanceTimersByTimeAsync(REWARDS_RECHECK_MS[0] ?? 0));
    expect(seen?.goal?.id).toBe('W04');
    expect(seen?.alsoDone).toBeUndefined();
  });
});
