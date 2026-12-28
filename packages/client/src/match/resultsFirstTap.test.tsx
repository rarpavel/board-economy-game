// @vitest-environment jsdom
/** Spec §25 З712: a press on a button of the results does not end the entry animation, so the button stays under the finger. */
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
  seats: [seat(0, 250), seat(1, 200)],
  cells: [
    { index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
    { index: 1, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null },
  ],
  result: { ranking: [0, 1] },
} as unknown as State;

describe('the first tap on the results (З712)', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results state={state} config={config} you={1} onLeave={() => {}} mode="normal" />
        </I18nProvider>,
      ),
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const playing = (): boolean =>
    host.querySelector('[data-testid="results"]')?.getAttribute('data-sequence') === 'on';
  const press = (el: Element | null | undefined): void =>
    act(() => {
      if (el == null) throw new Error('nothing to press');
      el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });

  it('a press on a button leaves the animation playing', () => {
    expect(playing()).toBe(true);
    const buttons = [...host.querySelectorAll('button')];
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) press(b.firstElementChild ?? b);
    expect(playing()).toBe(true);
  });

  it('a press on the story slider leaves it playing too', () => {
    const range = document.createElement('input');
    host.querySelector('[data-testid="results"]')?.append(range);
    press(range);
    expect(playing()).toBe(true);
  });

  it('a press anywhere else still skips it', () => {
    press(host.querySelector('[data-testid="results-heading"]'));
    expect(playing()).toBe(false);
  });
});
