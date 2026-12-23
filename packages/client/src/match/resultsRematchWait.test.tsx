// @vitest-environment jsdom
/** Scenario audit r1 group 2 C1: the rematch count says who it waits for, and a person left out is told so. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

describe('results: who the rematch waits for, and a missed rematch (scenario audit r1 group 2 C1)', () => {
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

  type Count = { type: 'rematch'; ready: (0 | 1 | 2 | 3)[]; of: number; msLeft: number };
  const render = (rematch: Count | null, voters: number[] = [0, 1, 2]): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            you={2}
            onLeave={() => {}}
            mode="none"
            rematch={rematch}
            voters={voters}
            onRematch={() => {}}
          />
        </I18nProvider>,
      ),
    );
  const text = (id: string): string | null =>
    host.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

  it('the count names the other people who have not pressed «Реванш» yet', () => {
    // Outside a match screen a seat is named by its number (seat 1 = «2»); the viewer (seat 2) is never named.
    render({ type: 'rematch', ready: [0], of: 4, msLeft: 40_000 }, [0, 1, 2, 3]);
    expect(text('rematch-count')).toContain('1 з 4 готові · 0:40');
    expect(text('rematch-waiting')).toBe('Чекаємо: 2, 4');
  });

  it('once the viewer is ready only the others are named; nobody left = no line', () => {
    render({ type: 'rematch', ready: [0, 2], of: 3, msLeft: 30_000 });
    expect(text('rematch-waiting')).toBe('Чекаємо: 2');
    render({ type: 'rematch', ready: [0, 1, 2], of: 3, msLeft: 30_000 });
    expect(text('rematch-waiting')).toBeNull();
  });

  it('the window ended with the others ready and the viewer not: the viewer is told, not left with «На хаб» alone', () => {
    render({ type: 'rematch', ready: [0, 1], of: 3, msLeft: 2_000 });
    expect(text('rematch-missed')).toBeNull();
    act(() => vi.advanceTimersByTime(2_500));
    expect(text('rematch-missed')).toBe('Реванш почався без тебе: час на «Реванш» вийшов');
    expect(text('rematch-count')).toBeNull();
  });

  it('the viewer was ready: no «без тебе» when the window ends', () => {
    render({ type: 'rematch', ready: [0, 2], of: 3, msLeft: 1_000 });
    act(() => vi.advanceTimersByTime(1_500));
    expect(text('rematch-missed')).toBeNull();
  });
});
