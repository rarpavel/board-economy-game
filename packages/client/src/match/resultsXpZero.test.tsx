// @vitest-environment jsdom
/** Retention audit r3 M1 (З269): a match a bot played for the player says why it gave no XP. */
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

describe('results: 0 XP because a bot played (r3 M1)', () => {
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
  const render = async (xpZero: 'byBot' | null): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            left={new Set()}
            you={0}
            onLeave={() => undefined}
            clockMs={45 * 60_000}
            mode="none"
            loadRewards={loadRewards}
            xpZero={xpZero}
            onPlayAgain={() => undefined}
          />
        </I18nProvider>,
      ),
    );
  };

  it('says a bot played over half of the turns', async () => {
    await render('byBot');
    expect(host.querySelector('[data-testid="results-xp-zero"]')?.textContent).toBe(
      'XP не нараховано: понад половину твоїх ходів зіграв бот',
    );
  });

  it('without the room saying so there is no such line', async () => {
    await render(null);
    expect(host.querySelector('[data-testid="results-xp-zero"]')).toBeNull();
  });
});
