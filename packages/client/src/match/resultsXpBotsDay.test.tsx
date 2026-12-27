// @vitest-environment jsdom
/** Retention audit r3 L7 (spec §25 З443): the day's 4th bots-only match says why its XP is ×0.6. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { RewardsLoader } from './rewards.ts';
import { Results } from './Results.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  board: [{ kind: 'start' }, { kind: 'property', group: 'A', indexInGroup: 0 }],
  groups: { A: { price: 100, baseRent: 2, levelPrice: 100 } },
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  upgradeSaleBp: 5000,
  groupRentMultiplier: 2,
} as unknown as Config;
const state = {
  status: 'finished',
  seats: [
    { seat: 0, cash: 100, jailPasses: 0, role: null, status: 'active' },
    { seat: 1, cash: 900, jailPasses: 0, role: null, status: 'active' },
  ],
  cells: [
    { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
    { index: 1, owner: 1, level: 0, mortgage: null, builtAtGlobalTurn: null },
  ],
  result: { ranking: [1, 0] },
} as unknown as State;
const loadRewards: RewardsLoader = async () => ({ progress: null, goals: null });

describe('results: XP of a bots-only match cut for the day', () => {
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
  const render = async (clockMs: number, xpCut?: () => Promise<boolean>): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            left={new Set()}
            you={0}
            onLeave={() => undefined}
            clockMs={clockMs}
            mode="none"
            loadRewards={loadRewards}
            matchRewards={{ type: 'matchRewards', xp: 60, level: null, unlocked: [] }}
            onPlayAgain={() => undefined}
            {...(xpCut === undefined ? {} : { xpCut })}
          />
        </I18nProvider>,
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 0)));
  };
  const why = () => host.querySelector('[data-testid="results-xp-why"]')?.textContent ?? null;

  it('a cut match says so, in place of the clock line', async () => {
    await render(22 * 60_000, async () => true);
    expect(why()).toBe('Партія з ботами з 4-ї за день дає XP ×0,6');
    expect(host.querySelectorAll('[data-testid="results-xp-why"]')).toHaveLength(1);
  });
  it('a full-clock cut match says so too', async () => {
    await render(45 * 60_000, async () => true);
    expect(why()).toBe('Партія з ботами з 4-ї за день дає XP ×0,6');
  });
  it('not cut: the clock line as before, or nothing', async () => {
    await render(22 * 60_000, async () => false);
    expect(why()).toBe('Повний XP дає партія від 40 хвилин');
    await render(45 * 60_000, async () => false);
    expect(why()).toBeNull();
  });
  it('a failed read keeps the clock line', async () => {
    await render(22 * 60_000, async () => Promise.reject(new Error('offline')));
    expect(why()).toBe('Повний XP дає партія від 40 хвилин');
  });
});
