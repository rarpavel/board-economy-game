// @vitest-environment jsdom
/** Scenario audit g6 G3-H1: the results say what the match gave: the room's XP, the new level and achievements. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { MatchRewardsMsg } from '../net/session.ts';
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

describe('results: what the match gave', () => {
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

  const render = async (
    matchRewards: MatchRewardsMsg | null,
    load: RewardsLoader = loadRewards,
  ): Promise<void> => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            you={0}
            onLeave={() => {}}
            loadRewards={load}
            matchRewards={matchRewards}
          />
        </I18nProvider>,
      ),
    );
    await act(async () => new Promise((r) => setTimeout(r, 0)));
  };
  const text = (id: string): string | null =>
    host.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

  it("the room's XP, «Новий рівень», the achievements by name and where to find them", async () => {
    await render({ type: 'matchRewards', xp: 180, level: 2, unlocked: ['G01'] });
    expect(text('results-xp-gained')).toBe('+180 XP');
    expect(text('results-level-up')).toBe('Новий рівень 2!');
    expect(text('results-achievements')).toBe('Досягнення за партію: Перший крок');
    expect(text('results-rewards-where')).not.toBeNull();
  });

  it("without the progress read (no token, 401) the room's rewards still show", async () => {
    await render({ type: 'matchRewards', xp: 40, level: 3, unlocked: [] }, async () => ({
      progress: null,
      goals: null,
    }));
    expect(text('results-xp-gained')).toBe('+40 XP');
    expect(host.querySelector('#results-level')?.textContent).toBe('Рів. 3');
    expect(text('results-level-up')).toBe('Новий рівень 3!');
  });

  it('a level-up the progress read has not caught yet hides the old bar', async () => {
    await render({ type: 'matchRewards', xp: 200, level: 3, unlocked: [] });
    expect(host.querySelector('#results-level')?.textContent).toBe('Рів. 3');
    expect(host.querySelector('.results-xp .bar')).toBeNull();
  });

  it('before the room says: no level-up or achievement lines', async () => {
    await render(null);
    expect(text('results-level-up')).toBeNull();
    expect(text('results-achievements')).toBeNull();
  });
});
