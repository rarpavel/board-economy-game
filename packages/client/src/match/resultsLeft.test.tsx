// @vitest-environment jsdom
/** Spec §25 З1092: a player who left is ranked last (D158) even with the largest capital, and the results say why. */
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
const state = {
  status: 'finished',
  seats: [
    { seat: 0, cash: 300, jailPasses: 0, role: 'traveler', status: 'active' },
    { seat: 1, cash: 500, jailPasses: 0, role: 'negotiator', status: 'active' },
    { seat: 2, cash: 200, jailPasses: 0, role: 'builder', status: 'active' },
    { seat: 3, cash: 100, jailPasses: 0, role: 'financier', status: 'active' },
  ],
  result: { ranking: [1, 0, 2, 3] },
  cells: [
    { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
    { index: 1, owner: 1, level: 0, mortgage: null, builtAtGlobalTurn: null },
  ],
} as unknown as State;

describe('results: a player who left', () => {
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

  const render = (left: readonly number[]): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results state={state} config={config} you={0} onLeave={() => {}} left={new Set(left)} />
        </I18nProvider>,
      ),
    );
  const all = (id: string): string[] =>
    [...host.querySelectorAll(`[data-testid="${id}"]`)].map((e) => e.textContent ?? '');

  it('names it under the podium and in the table, and nowhere else', () => {
    render([1]);
    expect(all('results-other')).toHaveLength(1);
    expect(all('results-other')[0]).toMatch(/^4-те місце: .* · вихід з гри$/);
    const rows = all('result-row');
    expect(rows[3]).toContain('вихід з гри');
    expect(rows.slice(0, 3).join()).not.toContain('вихід з гри');
    expect(all('podium-left')).toEqual([]);
  });

  it('names it on the podium when three places are all there is to show', () => {
    render([1, 3]);
    expect(all('podium-left')).toEqual(['вихід з гри']);
  });

  it('says nothing when nobody left', () => {
    render([]);
    expect(host.textContent).not.toContain('вихід з гри');
  });
});
