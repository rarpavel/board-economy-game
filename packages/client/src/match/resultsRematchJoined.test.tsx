// @vitest-environment jsdom
/** Spec §25 З461, З466: the vote reads as given, its time runs before the first vote, and the table hears of a friend. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Results, type ResultsProps } from './Results.tsx';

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

describe('results: «Реванш» given, its countdown, and friends who join', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.useFakeTimers();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const render = (extra: Partial<ResultsProps> = {}): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            you={2}
            onLeave={() => {}}
            mode="none"
            onRematch={() => {}}
            onRematchTogether={() => {}}
            {...extra}
          />
        </I18nProvider>,
      ),
    );
  const text = (id: string): string | null =>
    host.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

  it('the button says the vote is in, and frees again when the rematch failed', () => {
    render();
    expect(text('rematch')).toBe('Реванш');
    render({ rematch: { type: 'rematch', ready: [2], of: 2, msLeft: 40_000 } });
    expect(text('rematch')).toBe('Ти в реванші');
    render({ rematch: null, rematchFailed: { again: false } });
    expect(text('rematch')).toBe('Реванш');
  });

  it('counts down before the first vote; after it the count line takes over', () => {
    render({ rematchOpenUntil: Date.now() + 52_000 });
    expect(text('rematch-how')).toBe('Реванш можна обрати ще 0:52');
    act(() => vi.advanceTimersByTime(2_000));
    expect(text('rematch-how')).toBe('Реванш можна обрати ще 0:50');
    render({
      rematchOpenUntil: Date.now() + 50_000,
      rematch: { type: 'rematch', ready: [0], of: 2, msLeft: 45_000 },
    });
    expect(text('rematch-how')).toBeNull();
    expect(text('rematch-count')).toContain('1 з 2 готові · 0:45');
  });

  it('the link button does not read like a second «Реванш»', () => {
    render();
    expect(text('rematch-together')).toBe('Додати ще друга');
  });

  it('names the friends who join, a friend without a known name too', () => {
    render();
    expect(text('rematch-guests')).toBeNull();
    render({ rematchGuests: ['Леся', null] });
    expect(text('rematch-guests')).toBe('До реваншу долучиться: Леся, друг за посиланням');
  });
});
