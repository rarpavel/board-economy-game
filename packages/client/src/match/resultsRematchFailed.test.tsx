// @vitest-environment jsdom
/** Network audit r2 N5: a rematch the server could not make is told, and «Реванш» can be pressed again. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { applyMessage, emptySession } from '../net/session.ts';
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

describe('results: a rematch that failed (network audit r2 N5)', () => {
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

  type Count = { type: 'rematch'; ready: (0 | 1 | 2 | 3)[]; of: number; msLeft: number };
  const render = (
    rematch: Count | null,
    failed: { again: boolean } | null,
    onRematch: () => void,
  ): void =>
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
            rematchFailed={failed}
            voters={[0, 2]}
            onRematch={onRematch}
          />
        </I18nProvider>,
      ),
    );
  const text = (id: string): string | null =>
    host.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;
  const button = (): HTMLButtonElement =>
    host.querySelector('[data-testid="rematch"]') as HTMLButtonElement;

  it('the notice drops the count; the voter is told and can press «Реванш» again', () => {
    const notice = {
      type: 'notice',
      seq: 9,
      notice: { kind: 'rematchFailed', again: true },
    } as const;
    const before = applyMessage(
      { ...emptySession('m'), rematch: { type: 'rematch', ready: [0, 2], of: 2, msLeft: 40_000 } },
      notice,
    );
    expect(before.rematch).toBeNull();
    expect(before.rematchFailed).toBe(notice);

    const votes = vi.fn();
    render({ type: 'rematch', ready: [0, 2], of: 2, msLeft: 40_000 }, null, votes);
    expect(button().getAttribute('aria-disabled')).toBe('true');
    expect(text('rematch-failed')).toBeNull();

    render(null, { again: true }, votes);
    expect(text('rematch-failed')).toBe('Реванш не вийшов: не вдалося створити нову партію');
    expect(button().getAttribute('aria-disabled')).toBe('false');
    act(() => button().click());
    expect(votes).toHaveBeenCalledTimes(1);
    // Pressed again: the line about the failure gives way to the new vote.
    expect(text('rematch-failed')).toBeNull();
  });

  it('after the last try the line stays and «Реванш» stays off', () => {
    const votes = vi.fn();
    render({ type: 'rematch', ready: [0, 2], of: 2, msLeft: 40_000 }, null, votes);
    render(null, { again: false }, votes);
    expect(text('rematch-failed')).toBe('Реванш не вийшов: не вдалося створити нову партію');
    expect(button().getAttribute('aria-disabled')).toBe('true');
    act(() => button().click());
    expect(votes).not.toHaveBeenCalled();
  });
});
