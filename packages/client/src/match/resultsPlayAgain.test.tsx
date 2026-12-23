// @vitest-environment jsdom
/**
 * Round-5 audit ui-4 L7: once the results room has closed after a solo match, «Нова гра» starts the same match again;
 * while «Реванш» is offered, or for a room with people, there is no second primary button.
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

describe('results: «Нова гра» after a solo match', () => {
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

  const render = (extra: { onRematch?: () => void; onPlayAgain?: () => void }): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results
            state={state}
            config={config}
            you={0}
            onLeave={() => {}}
            mode="none"
            {...extra}
          />
        </I18nProvider>,
      ),
    );
  const playAgain = (): HTMLButtonElement | null =>
    host.querySelector<HTMLButtonElement>('[data-testid="play-again"]');

  it('the room has closed: «Нова гра» is there and starts the match again', () => {
    let started = 0;
    render({ onPlayAgain: () => (started += 1) });
    expect(playAgain()?.textContent).toBe('Грати ще');
    act(() => playAgain()?.click());
    expect(started).toBe(1);
  });

  it('while «Реванш» is offered there is no «Нова гра»', () => {
    render({ onRematch: () => {}, onPlayAgain: () => {} });
    expect(host.querySelector('[data-testid="rematch"]')).not.toBeNull();
    expect(playAgain()).toBeNull();
  });

  it('a room with people (no solo shape): only «На хаб»', () => {
    render({});
    expect(playAgain()).toBeNull();
  });
});
