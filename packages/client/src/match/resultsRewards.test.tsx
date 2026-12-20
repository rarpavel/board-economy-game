// @vitest-environment jsdom
/**
 * UI redesign S6 (texts-v1 §4.72): level, «+N XP» of the match and the weekly goal on the results screen. The room does not
 * send XP, so the screen re-reads the progress until the running total grows; nothing shows without an answer.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { GoalsView } from '../net/goals.ts';
import { Results } from './Results.tsx';
import { pickGoal, REWARDS_RECHECK_MS, type RewardsLoader, type RewardsRead } from './rewards.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  board: [{ kind: 'start' }],
  groups: {},
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  upgradeSaleBp: 5000,
  groupRentMultiplier: 2,
} as unknown as Config;
const state = {
  status: 'finished',
  seats: [
    { seat: 0, cash: 300, jailPasses: 0, role: null, status: 'active' },
    { seat: 1, cash: 500, jailPasses: 0, role: null, status: 'active' },
  ],
  cells: [{ index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null }],
  result: { ranking: [1, 0] },
} as unknown as State;

const goals = (progress: number): GoalsView => ({
  goals: [
    { slot: 0, id: 'W10', group: 'social', target: 1, progress: 0, done: false },
    { slot: 1, id: 'W01', group: 'game', target: 3, progress, done: progress >= 3 },
  ],
  canReplace: false,
  resetsAt: '2026-12-21T00:00:00Z',
});
const read = (xpTotal: number, xp: number, goalProgress: number): RewardsRead => ({
  progress: { view: { level: 3, stars: 0, xp, next: 300 }, xpTotal },
  goals: goals(goalProgress),
});

describe('results: level, XP and the weekly goal', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.useFakeTimers();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const render = async (you: number | null, load: RewardsLoader): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            you={you}
            onLeave={() => {}}
            mode="none"
            loadRewards={load}
          />
        </I18nProvider>,
      ),
    );
  };
  const text = (id: string): string | null =>
    host.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

  it('shows the level at once and «+N XP» once the total grows', async () => {
    const load = vi
      .fn<RewardsLoader>()
      .mockResolvedValueOnce(read(1000, 100, 1))
      .mockResolvedValueOnce(read(1120, 220, 2));
    await render(0, load);
    expect(host.querySelector('#results-level')?.textContent).toBe('Рів. 3');
    expect(text('results-xp-gained')).toBeNull();
    expect(text('results-goal')).toBe('Ціль тижня: Заверши 3 партії1 / 3');
    await act(async () => vi.advanceTimersByTimeAsync(REWARDS_RECHECK_MS[0] ?? 0));
    expect(text('results-xp-gained')).toBe('+120 XP');
    expect(text('results-goal')).toContain('2 / 3');
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('stops after the last re-read when nothing grows', async () => {
    const load = vi.fn<RewardsLoader>().mockResolvedValue(read(1000, 100, 1));
    await render(0, load);
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(load).toHaveBeenCalledTimes(1 + REWARDS_RECHECK_MS.length);
    expect(text('results-xp-gained')).toBeNull();
  });

  it('no answer, no panel; a spectator reads nothing', async () => {
    const empty = vi.fn<RewardsLoader>().mockResolvedValue({ progress: null, goals: null });
    await render(0, empty);
    expect(host.querySelector('[data-testid="results-xp"]')).toBeNull();
    const spectator = vi.fn<RewardsLoader>();
    act(() => root.unmount());
    root = createRoot(host);
    await render(null, spectator);
    expect(spectator).not.toHaveBeenCalled();
  });

  it('a goal this match finished keeps its row with the check; a rejected read shows nothing', async () => {
    const load = vi
      .fn<RewardsLoader>()
      .mockResolvedValueOnce(read(1000, 100, 2))
      .mockResolvedValueOnce({
        ...read(1120, 220, 3),
        goals: {
          ...goals(3),
          goals: [
            ...goals(3).goals,
            { slot: 2, id: 'W02', group: 'game', target: 5, progress: 0, done: false },
          ],
        },
      });
    await render(0, load);
    await act(async () => vi.advanceTimersByTimeAsync(REWARDS_RECHECK_MS[0] ?? 0));
    expect(text('results-goal')).toContain('Заверши 3 партії');
    expect(host.querySelector('[data-testid="results-goal"] [role="img"]')).not.toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    await render(0, vi.fn<RewardsLoader>().mockRejectedValue(new Error('x')));
    expect(host.querySelector('[data-testid="results-xp"]')).toBeNull();
  });

  it('picks the first unfinished game goal', () => {
    expect(pickGoal(goals(1))?.id).toBe('W01');
    expect(pickGoal(null)).toBeNull();
  });
});
