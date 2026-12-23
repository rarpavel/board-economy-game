// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalsView } from '../net/goals.ts';
import {
  movedGoal,
  REWARDS_RECHECK_MS,
  useMatchRewards,
  type MatchRewards,
  type RewardsLoader,
} from './rewards.ts';

const view = (aucProgress: number, infraDone: boolean, matches: number): GoalsView => ({
  goals: [
    { slot: 0, id: 'W05', group: 'game', target: 1, progress: aucProgress, done: aucProgress >= 1 },
    { slot: 1, id: 'W04', group: 'game', target: 1, progress: infraDone ? 1 : 0, done: infraDone },
    { slot: 2, id: 'W01', group: 'game', target: 3, progress: matches, done: matches >= 3 },
  ],
  canReplace: false,
  resetsAt: '2026-12-28T00:00:00Z',
});

describe('movedGoal (retention audit H2)', () => {
  it('prefers a goal this match finished over one that only grew', () => {
    expect(movedGoal(view(0, false, 0), view(0, true, 1))?.id).toBe('W04');
  });
  it('shows a goal that grew when none finished', () => {
    expect(movedGoal(view(0, false, 0), view(0, false, 1))?.id).toBe('W01');
  });
  it('is null when nothing moved, or without an earlier read', () => {
    expect(movedGoal(view(0, false, 1), view(0, false, 1))).toBeNull();
    expect(movedGoal(null, view(0, false, 1))).toBeNull();
  });
  it('ignores a slot whose goal was replaced', () => {
    const after: GoalsView = {
      ...view(0, false, 0),
      goals: [{ slot: 0, id: 'W06', group: 'game', target: 1, progress: 1, done: true }],
    };
    expect(movedGoal(view(0, false, 0), after)).toBeNull();
  });
});

describe('useMatchRewards shows the goal the match moved, not the first unfinished one', () => {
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

  it('switches from the guess to the finished goal once XP arrives', async () => {
    const progress = (xpTotal: number) => ({
      view: { level: 2, stars: 0, xp: 10, next: 300 },
      xpTotal,
    });
    const load = vi
      .fn<RewardsLoader>()
      .mockResolvedValueOnce({ progress: progress(100), goals: view(0, false, 0) })
      .mockResolvedValue({ progress: progress(340), goals: view(0, true, 1) });
    await act(async () => root.render(<Probe load={load} />));
    expect(seen?.goal?.id).toBe('W05');
    await act(async () => vi.advanceTimersByTimeAsync(REWARDS_RECHECK_MS[0] ?? 0));
    expect(seen?.gained).toBe(240);
    expect(seen?.goal?.id).toBe('W04');
    expect(seen?.goal?.done).toBe(true);
  });
});
