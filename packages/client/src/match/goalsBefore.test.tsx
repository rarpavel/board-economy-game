// @vitest-environment jsdom
/**
 * Scenario audit r2 G6-M1: the results screen opens after the meta worker has counted the match, so the goals read
 * while the match ran are what the moved goal is found against.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalsView } from '../net/goals.ts';
import {
  useGoalsBefore,
  useMatchRewards,
  type GoalsBeforeLoader,
  type MatchRewards,
  type RewardsLoader,
} from './rewards.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const view = (setByTrade: number, levels: number): GoalsView => ({
  goals: [
    { slot: 0, id: 'W06', group: 'game', target: 1, progress: setByTrade, done: setByTrade >= 1 },
    { slot: 1, id: 'W03', group: 'game', target: 3, progress: levels, done: levels >= 3 },
    { slot: 2, id: 'W09', group: 'together', target: 1, progress: 0, done: false },
  ],
  canReplace: false,
  resetsAt: '2026-12-28T00:00:00Z',
});
const counted = { view: { level: 2, stars: 0, xp: 90, next: 190 }, xpTotal: 240 };

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('results find the moved goal against the read taken during the match', () => {
  let seen: MatchRewards | null = null;
  // The worker has already counted the match: the first read shows the goal done and XP that will not grow.
  const load: RewardsLoader = async () => ({ progress: counted, goals: view(0, 3) });
  function Probe({ before }: { before: GoalsView | null }) {
    seen = useMatchRewards(true, load, before);
    return null;
  }

  it('the first read is already counted: with the earlier read the finished goal shows', async () => {
    await act(async () => root.render(<Probe before={view(0, 1)} />));
    expect(seen?.goal?.id).toBe('W03');
    expect(seen?.goal?.done).toBe(true);
  });

  it('an earlier read from last week is not the baseline: the guess, as without it', async () => {
    await act(async () =>
      root.render(<Probe before={{ ...view(0, 1), resetsAt: '2026-12-21T00:00:00Z' }} />),
    );
    expect(seen?.goal?.id).toBe('W06');
  });

  it('without the earlier read it falls back to the guess (the first unfinished game goal)', async () => {
    await act(async () => root.render(<Probe before={null} />));
    expect(seen?.goal?.id).toBe('W06');
  });
});

describe('useGoalsBefore', () => {
  let got: GoalsView | null = null;
  function Probe({ id, active, load }: { id: string; active: boolean; load: GoalsBeforeLoader }) {
    got = useGoalsBefore(id, active, load);
    return null;
  }

  it('reads once per match while the seat plays, and keeps that read after the match ends', async () => {
    const load = vi.fn<GoalsBeforeLoader>().mockResolvedValue(view(0, 1));
    await act(async () => root.render(<Probe id="m1" active load={load} />));
    expect(got?.goals[1]?.progress).toBe(1);
    await act(async () => root.render(<Probe id="m1" active={false} load={load} />));
    expect(got?.goals[1]?.progress).toBe(1);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('does not read for a spectator, and a new match does not reuse the old read', async () => {
    const load = vi.fn<GoalsBeforeLoader>().mockResolvedValue(view(0, 1));
    await act(async () => root.render(<Probe id="m1" active={false} load={load} />));
    expect(load).not.toHaveBeenCalled();
    expect(got).toBeNull();
    await act(async () => root.render(<Probe id="m1" active load={load} />));
    await act(async () => root.render(<Probe id="m2" active={false} load={load} />));
    expect(got).toBeNull();
  });

  it('a failed read leaves nothing', async () => {
    const load = vi.fn<GoalsBeforeLoader>().mockRejectedValue(new Error('net'));
    await act(async () => root.render(<Probe id="m1" active load={load} />));
    expect(got).toBeNull();
  });
});
