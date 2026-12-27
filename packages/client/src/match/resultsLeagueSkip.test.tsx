// @vitest-environment jsdom
/** Spec §25 З7: without league points the results say why, in one line, when the room sent a reason. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { LeagueSkipWhy } from '../net/session.ts';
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

describe('results: why no league points', () => {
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

  const render = (
    league: number | null,
    leagueSkip: LeagueSkipWhy | null,
    locale: 'uk' | 'en' = 'uk',
  ): string | null => {
    act(() =>
      root.render(
        <I18nProvider locale={locale}>
          <Results
            state={state}
            config={config}
            you={0}
            onLeave={() => {}}
            league={league}
            leagueSkip={leagueSkip}
          />
        </I18nProvider>,
      ),
    );
    return host.querySelector('[data-testid="results-league-skip"]')?.textContent ?? null;
  };

  it('a reason, no points: the reason line; points win; no reason, no line', () => {
    expect(render(null, null)).toBeNull();
    expect(render(null, 'device')).toBe(
      'У лігу не пішло: один пристрій або одна мережа, а ви ще не друзі',
    );
    expect(render(null, 'guest', 'en')).toBe(
      'Not counted for the league: link a sign-in in Profile',
    );
    expect(render(2, 'short')).toBeNull();
  });
});
