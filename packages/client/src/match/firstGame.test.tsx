// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { firstGameCard, type Offer } from './ActionBar.tsx';
import { Results, type FirstGameResults } from './Results.tsx';
import { isFirstGame, markFirstGame } from '../net/connection.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('first game cards (#95 decisions 2 and 5)', () => {
  const at = (round: number): State => ({ round }) as unknown as State;
  const roll = (again: boolean): Offer => ({ kind: 'roll', again });

  it('role card instead of the role pick, goal card on the first roll of round 1 only', () => {
    expect(firstGameCard(at(1), { kind: 'waitRoles' }, true)).toBe('role');
    expect(firstGameCard(at(1), { kind: 'pickRole', roles: ['builder', 'logist'] }, true)).toBe(
      'role',
    );
    expect(firstGameCard(at(1), roll(false), true)).toBe('goal');
    expect(firstGameCard(at(1), roll(true), true)).toBeNull();
    expect(firstGameCard(at(2), roll(false), true)).toBeNull();
    expect(firstGameCard(at(1), { kind: 'end' }, true)).toBeNull();
  });

  it('nothing outside the first game', () => {
    expect(firstGameCard(at(1), { kind: 'waitRoles' }, false)).toBeNull();
    expect(firstGameCard(at(1), roll(false), false)).toBeNull();
  });

  it('the tab remembers which match was created with the preset', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    expect(isFirstGame(storage, 'm1')).toBe(false);
    markFirstGame(storage, 'm1');
    expect(isFirstGame(storage, 'm1')).toBe(true);
    expect(isFirstGame(storage, 'm2')).toBe(false);
  });
});

describe('first game results (#95 decision 7, D67, D68)', () => {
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

  const config = {
    board: [{ kind: 'start' }, { kind: 'property', group: 'A', indexInGroup: 0 }],
    groups: { A: { price: 100, baseRent: 2, levelPrice: 100 } },
    infra: { price: 200, rentByCount: [25, 50, 100, 200] },
    jailFine: 50,
    redeemFeeBp: 1000,
    upgradeSaleBp: 5000,
    groupRentMultiplier: 2,
  } as unknown as Config;
  const finished = (me: 'active' | 'bankrupt'): State =>
    ({
      status: 'finished',
      seats: [
        { seat: 0, cash: me === 'bankrupt' ? 0 : 300, jailPasses: 0, role: null, status: me },
        { seat: 1, cash: 500, jailPasses: 0, role: null, status: 'active' },
      ],
      cells: [
        { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
        { index: 1, owner: 1, level: 0, mortgage: null, builtAtGlobalTurn: null },
      ],
    }) as unknown as State;

  const render = (state: State, first: FirstGameResults): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results state={state} config={config} you={0} onLeave={() => {}} firstGame={first} />
        </I18nProvider>,
      ),
    );
  const buttons = (): string[] =>
    [...host.querySelectorAll('.results-actions button')].map((b) => b.textContent ?? '');

  it('a finished first game leads to friends, then «Грати ще», then the hub; no rematch', () => {
    const onFriends = vi.fn();
    const onNewGame = vi.fn();
    render(finished('active'), { onFriends, onNewGame, why: null, cellLabel: String });
    // Retention audit r1 M3 (З147, changes D67): a winner who came alone also gets «Грати ще».
    expect(buttons()).toEqual(['Зіграти з друзями', 'Грати ще', 'На головну']);
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="new-game"]')?.click());
    expect(onNewGame).toHaveBeenCalledOnce();
    expect(host.querySelector('[data-testid="play-friends"]')?.className).toBe('rl-cta rl-cta-md');
    expect(host.querySelector('[data-testid="why"]')).toBeNull();
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="play-friends"]')?.click());
    expect(onFriends).toHaveBeenCalledOnce();
  });

  it('a bankrupt newcomer gets «Нова гра» first and the three «Чому так сталося» lines', () => {
    const onNewGame = vi.fn();
    render(finished('bankrupt'), {
      onFriends: vi.fn(),
      onNewGame,
      why: { payment: { amount: 120, cell: 1, owner: 1 }, cash: 40, assets: 30, tip: 'group' },
      cellLabel: (c) => `Клітинка ${c}`,
    });
    expect(buttons()).toEqual(['Грати ще', 'Зіграти з друзями']);
    const why = host.querySelector('[data-testid="why"]');
    expect(why?.querySelectorAll('p')).toHaveLength(3);
    expect(why?.textContent).toContain('Клітинка 1');
    expect(why?.textContent).toContain('×2');
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="new-game"]')?.click());
    expect(onNewGame).toHaveBeenCalledOnce();
  });
});
