// @vitest-environment jsdom
/**
 * UI redesign S6 (plan C6, texts-v1 §4.72): the place large without the player's gender, the gap to the leader, the podium of
 * the first three with the winner in the middle, places past the podium as chips, the viewer's capital in tiles.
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

describe('results: the moment of the win', () => {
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

  const render = (you: number | null, locale: 'uk' | 'en' = 'uk', clockMs?: number): void =>
    act(() =>
      root.render(
        <I18nProvider locale={locale}>
          <Results
            state={state}
            config={config}
            you={you}
            onLeave={() => {}}
            mode="none"
            {...(clockMs === undefined ? {} : { clockMs })}
          />
        </I18nProvider>,
      ),
    );
  const text = (id: string): string | null =>
    host.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;

  it('second place: the place large and the gap to the leader', () => {
    render(0);
    expect(text('results-heading')).toBe('2-ге місце');
    expect(text('results-gap')).toBe('До лідера бракувало 50');
  });

  it('the winner sees «Перемога» and no gap', () => {
    render(2);
    expect(text('results-heading')).toBe('Перемога');
    expect(text('results-gap')).toBeNull();
    render(2, 'en');
    expect(text('results-heading')).toBe('Victory');
  });

  it('a spectator sees «Підсумки» and no own capital', () => {
    render(null);
    expect(text('results-heading')).toBe('Підсумки');
    expect(host.querySelector('[data-testid="results-mine"]')).toBeNull();
    expect(host.querySelector('.results-kicker')).toBeNull();
  });

  it('the rest of the page is inert under the layer, the match toast stays live; focus starts on the heading', () => {
    const other = document.createElement('div');
    const toast = document.createElement('p');
    toast.dataset['testid'] = 'toast';
    document.body.append(other, toast);
    render(0);
    expect(other.hasAttribute('inert')).toBe(true);
    expect(toast.hasAttribute('inert')).toBe(false);
    expect(host.hasAttribute('inert')).toBe(false);
    expect(document.activeElement?.getAttribute('data-testid')).toBe('results-heading');
    act(() => root.render(<></>));
    expect(other.hasAttribute('inert')).toBe(false);
    other.remove();
    toast.remove();
  });

  it('the podium holds the first three, the winner in the middle; the fourth is a chip', () => {
    render(1);
    const pods = [...host.querySelectorAll<HTMLElement>('[data-testid="podium-place"]')];
    expect(pods.map((p) => p.dataset['place'])).toEqual(['1', '2', '3']);
    expect(pods.map((p) => p.style.order)).toEqual(['2', '1', '3']);
    expect(pods[2]?.getAttribute('aria-current')).toBe('true');
    expect(pods[0]?.textContent).toContain('1-ше місце: 3 · 400');
    expect(text('results-other')).toBe('4-те місце: 4 · 50');
    expect(text('results-heading')).toBe('3-тє місце');
  });

  it('the own capital in tiles', () => {
    render(0);
    const tiles = [...host.querySelectorAll('.results-tiles dd')].map((d) => d.textContent);
    expect(tiles).toEqual(['250', '100', '0']);
  });

  it('the kicker carries the match clock when it is known', () => {
    render(0, 'uk', 40 * 60_000);
    expect(host.querySelector('.results-kicker')?.textContent).toBe('Партію завершено · 40:00');
  });
});
