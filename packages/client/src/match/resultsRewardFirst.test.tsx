// @vitest-environment jsdom
/**
 * Retention audit r3 M3 (З267): on 360×640 the new level and «Вдягнути» came under the buttons, pushed down by the loss
 * tip and the short-match XP line. A new level now comes before both.
 */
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

describe('results: a new level before the tip and the XP line (r3 M3)', () => {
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
  const before = (a: string, b: string): boolean => {
    const x = host.querySelector(`[data-testid="${a}"]`);
    const y = host.querySelector(`[data-testid="${b}"]`);
    if (x === null || y === null) throw new Error(`missing ${x === null ? a : b}`);
    return (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  };

  it('a loss with a new level: level, reward, then the XP line and the tip', async () => {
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
            mode="none"
            loadRewards={loadRewards}
            matchRewards={{ type: 'matchRewards', xp: 150, level: 2, unlocked: [] }}
            wear={async () => true}
            onPlayAgain={() => undefined}
          />
        </I18nProvider>,
      ),
    );
    expect(before('results-level-up', 'results-level-reward')).toBe(true);
    expect(before('results-level-reward', 'results-xp-why')).toBe(true);
    expect(before('results-level-reward', 'results-tip')).toBe(true);
    expect(before('results-tip', 'play-again')).toBe(true);
  });
});
