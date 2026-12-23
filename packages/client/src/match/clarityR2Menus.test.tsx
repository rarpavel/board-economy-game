// @vitest-environment jsdom
/** Clarity audit r2 menus M9, L2: «Реванш» says how long it stays; deleting an account has a plain way back. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Results } from './Results.tsx';
import { DeleteAccount } from '../account/DeleteAccount.tsx';
import type { AccountApi } from '../net/account.ts';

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

describe('clarity audit r2 menus: a way back is named', () => {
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
  const text = (id: string): string | null =>
    host.querySelector(`[data-testid="${id}"]`)?.textContent ?? null;
  const results = (
    rematch: { type: 'rematch'; ready: (0 | 1 | 2)[]; of: number; msLeft: number } | null,
  ) =>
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
            voters={[0, 1, 2]}
            onRematch={() => {}}
          />
        </I18nProvider>,
      ),
    );

  it('M9: before anyone votes, «Реванш» says it stays for a minute', () => {
    results(null);
    expect(text('rematch-how')).toBe('Реванш можна обрати протягом хвилини після фіналу');
  });

  it('M9: once the count runs, the count says the time instead', () => {
    results({ type: 'rematch', ready: [0], of: 3, msLeft: 40_000 });
    expect(text('rematch-how')).toBeNull();
    expect(text('rematch-count')).not.toBeNull();
  });

  it('L2: the way out of deleting is «Залишити акаунт», a full button', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <DeleteAccount api={{} as AccountApi} guest onCancel={() => {}} />
        </I18nProvider>,
      ),
    );
    const cancel = host.querySelector('[data-testid="delete-cancel"]');
    expect(cancel?.textContent).toBe('Залишити акаунт');
    expect(cancel?.className).toBe('rl-btn2');
  });
});
