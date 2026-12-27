// @vitest-environment jsdom
/** Retention audit r2 M3 (З263): the loss tip leads the body, and a match under 40 minutes of clock explains its XP. */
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

describe('results: XP of a short match (r2 M3)', () => {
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
  const render = async (clockMs: number): Promise<void> => {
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
            matchRewards={{ type: 'matchRewards', xp: 51, level: null, unlocked: [] }}
            onPlayAgain={() => undefined}
          />
        </I18nProvider>,
      ),
    );
  };

  it('under 40 minutes the XP says full XP needs 40', async () => {
    await render(22 * 60_000);
    expect(host.querySelector('[data-testid="results-xp-why"]')?.textContent).toBe(
      'Повний XP дає партія від 40 хвилин',
    );
  });

  it('a room with a newcomer (learning pace may give full XP) has no such line', async () => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            left={new Set()}
            you={0}
            onLeave={() => undefined}
            clockMs={22 * 60_000}
            newcomerRoom
            mode="none"
            loadRewards={loadRewards}
            matchRewards={{ type: 'matchRewards', xp: 51, level: null, unlocked: [] }}
            onPlayAgain={() => undefined}
          />
        </I18nProvider>,
      ),
    );
    expect(host.querySelector('[data-testid="results-xp-why"]')).toBeNull();
  });

  it('from 40 minutes there is no such line', async () => {
    await render(45 * 60_000);
    expect(host.querySelector('[data-testid="results-xp-why"]')).toBeNull();
  });

  it('the loss tip comes before the rewards and the actions', async () => {
    await render(22 * 60_000);
    const tip = host.querySelector('[data-testid="results-tip"]');
    const xp = host.querySelector('[data-testid="results-xp"]');
    const again = host.querySelector('[data-testid="play-again"]');
    if (tip === null || xp === null || again === null) throw new Error('missing results parts');
    expect(tip.compareDocumentPosition(xp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tip.compareDocumentPosition(again) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
