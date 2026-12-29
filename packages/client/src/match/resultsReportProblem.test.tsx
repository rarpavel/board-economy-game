// @vitest-environment jsdom
/** Spec §25 З990: «Повідомити про проблему» is on the results too, last, after the actions; its letter names the match. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { tabStorage } from '../app/storage.ts';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { saveSeat } from '../net/connection.ts';
import { Results, type FirstGameResults } from './Results.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MATCH = '3f2a91bc-0c1d-4e5f-8a9b-112233445566';
const config = {
  board: [{ kind: 'start' }],
  groups: {},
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
  cells: [{ index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null }],
  result: { ranking: [0, 1] },
} as unknown as State;
const firstGame: FirstGameResults = {
  onFriends: () => {},
  onNewGame: () => {},
  why: null,
  cellLabel: String,
};

describe('«Повідомити про проблему» on the results (З990)', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    saveSeat(tabStorage(), { matchId: MATCH, seatToken: 'seat-token' });
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    tabStorage().clear();
  });
  const find = (sel: string): HTMLElement | null => host.querySelector<HTMLElement>(sel);

  it.each([
    ['a usual match', null],
    ['the first game', firstGame],
  ])('%s: after the actions, with the match in the letter', (_, first) => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results state={state} config={config} you={1} onLeave={() => {}} firstGame={first} />
        </I18nProvider>,
      ),
    );
    const link = find('.results-body [data-testid="report-problem"]') as HTMLAnchorElement;
    expect(link.textContent).toBe('Повідомити про проблему');
    expect(new URL(link.href).searchParams.get('body')).toContain(`Партія: ${MATCH}`);
    const actions = find('.results-actions');
    expect(actions?.contains(link)).toBe(false);
    expect(
      (actions?.compareDocumentPosition(link) ?? 0) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it('a tap opens the text to copy and leaves the results as they are', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Results state={state} config={config} you={1} onLeave={() => {}} />
        </I18nProvider>,
      ),
    );
    const link = find('[data-testid="report-problem"]');
    link?.addEventListener('click', (e) => e.preventDefault(), { once: true });
    act(() => link?.click());
    expect(find('[data-testid="report-copy-text"]')).not.toBeNull();
    expect(find('.results-actions')).not.toBeNull();
  });
});
