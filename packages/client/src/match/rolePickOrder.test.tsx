// @vitest-environment jsdom
/** Scenario audit r1 group 1 L-1: the role pick says why the start cash differs by seat (spec §11, D192, D200). */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { formatAmount } from '../i18n/i18n.ts';
import { RolePick, startOrder } from './RolePick.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  startCash: 1800,
  startCashStepPerSeat: 60,
  roles: {
    builder: { id: 'builder', upgradeDiscountBp: 1500 },
    traveler: { id: 'traveler', passStartExtra: 30 },
  },
} as unknown as Config;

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

const render = (order: ReturnType<typeof startOrder>): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <RolePick
          roles={['builder', 'traveler']}
          config={config}
          busy={false}
          newcomerRoom={false}
          skin={null}
          deadline={null}
          order={order}
          onPick={() => undefined}
        />
      </I18nProvider>,
    ),
  );

describe('turn order and start cash on the role pick', () => {
  it('seat in turn order and its start cash', () => {
    expect(startOrder(config, 3, 4)).toEqual({ n: 4, players: 4, cash: 1980 });
    expect(startOrder(config, 0, 4)).toEqual({ n: 1, players: 4, cash: 1800 });
    expect(startOrder(config, null, 4)).toBeNull();
    expect(startOrder({ ...config, startCashStepPerSeat: 0 }, 2, 4)).toBeNull();
  });

  it('says the later seats start with more', () => {
    render(startOrder(config, 3, 4));
    expect(host.querySelector('[data-testid="role-order"]')?.textContent).toBe(
      `Твоя черга: 4 з 4 · старт ${formatAmount('uk', 1980)}. Хто ходить пізніше, починає з більшими грошима`,
    );
  });

  it('no line without an order', () => {
    render(null);
    expect(host.querySelector('[data-testid="role-order"]')).toBeNull();
  });
});
