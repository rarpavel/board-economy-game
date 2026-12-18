// @vitest-environment jsdom
/** Issue 115 decision 7: «Ліга: +N» under the results table only when the room sent this seat's points. */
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
    { seat: 0, cash: 300, jailPasses: 0, role: null, status: 'active' },
    { seat: 1, cash: 500, jailPasses: 0, role: null, status: 'active' },
  ],
  cells: [
    { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
    { index: 1, owner: 1, level: 0, mortgage: null, builtAtGlobalTurn: null },
  ],
} as unknown as State;

describe('results: league line', () => {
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

  const render = (league: number | null, locale: 'uk' | 'en' = 'uk'): string | null => {
    act(() =>
      root.render(
        <I18nProvider locale={locale}>
          <Results state={state} config={config} you={0} onLeave={() => {}} league={league} />
        </I18nProvider>,
      ),
    );
    return host.querySelector('[data-testid="results-league"]')?.textContent ?? null;
  };

  it('no points, no line; then «Ліга: +N»', () => {
    expect(render(null)).toBeNull();
    expect(render(2)).toBe('Ліга: +2');
    expect(render(3, 'en')).toBe('League: +3');
  });
});
