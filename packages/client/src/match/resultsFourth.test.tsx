// @vitest-environment jsdom
/**
 * Scenario audit r5 group 2 L-9 (spec §25 З424): the fourth place stands right under the podium, in its head, and the
 * capital tile of levels reads «Будівлі», not «Рівні», which was read as the player's level.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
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
const seat = (n: number, cash: number) => ({
  seat: n,
  cash,
  jailPasses: 0,
  role: null,
  status: 'active',
});
const state = {
  status: 'finished',
  seats: [seat(0, 250), seat(1, 200), seat(2, 400), seat(3, 50)],
  cells: [
    { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
    { index: 1, owner: 0, level: 0, mortgage: null, builtAtGlobalTurn: null },
  ],
  result: { ranking: [2, 0, 1, 3] },
} as unknown as State;

describe('results: the fourth under the podium', () => {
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

  it('puts the fourth next to the podium and names the levels tile «Будівлі»', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results state={state} config={config} you={0} onLeave={() => {}} mode="none" />
        </I18nProvider>,
      ),
    );
    const rest = host.querySelector('[data-testid="results-other"]');
    expect(rest?.textContent).toBe('4-те місце: 4 · 50');
    expect(rest?.previousElementSibling?.getAttribute('data-testid')).toBe('results-podium');
    expect([...host.querySelectorAll('.results-tiles dt')].map((d) => d.textContent)).toContain(
      'Будівлі',
    );
  });
});
