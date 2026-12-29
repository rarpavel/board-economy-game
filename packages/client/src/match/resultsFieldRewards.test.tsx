// @vitest-environment jsdom
/** Spec §25 З910: the results name the field achievements with the others, and skip an id without a text. */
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
    { seat: 0, cash: 300, jailPasses: 0, role: null, status: 'active' },
    { seat: 1, cash: 500, jailPasses: 0, role: null, status: 'active' },
  ],
  cells: [
    { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
    { index: 1, owner: 1, level: 0, mortgage: null, builtAtGlobalTurn: null },
  ],
} as unknown as State;

const loadRewards: RewardsLoader = async () => ({
  progress: { xpTotal: 180, view: { level: 2, stars: 0, xp: 30, next: 190 } },
  goals: null,
});

describe('results: field achievements', () => {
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

  it('names both kinds in one line; an id this client does not know is left out', async () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            you={0}
            onLeave={() => {}}
            loadRewards={loadRewards}
            matchRewards={{ type: 'matchRewards', xp: 180, level: null, unlocked: ['G01', 'Z99'] }}
            fieldRewards={['F05', 'F91', 'F77']}
          />
        </I18nProvider>,
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 0)));
    expect(host.querySelector('[data-testid="results-achievements"]')?.textContent).toBe(
      'Досягнення за партію: Перший крок, Повний хід, Усі поля',
    );
  });
});
