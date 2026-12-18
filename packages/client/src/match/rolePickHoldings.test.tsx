// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ownedCells } from './ActionBar.tsx';
import { RolePick } from './RolePick.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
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

const render = (holdings: readonly string[]): void =>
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
          holdings={holdings}
          onPick={() => undefined}
        />
      </I18nProvider>,
    ),
  );

describe('start object on the role pick (D53)', () => {
  it('lists the cells of the seat in board order', () => {
    const state = {
      cells: [{ owner: null }, { owner: 2 }, { owner: 0 }, { owner: 2 }],
    } as unknown as State;
    expect(ownedCells(state, 2)).toEqual([1, 3]);
    expect(ownedCells(state, 1)).toEqual([]);
    expect(ownedCells(state, null)).toEqual([]);
  });

  it('shows the start object under «Моє майно»', () => {
    render(['Маяк · 120']);
    expect(host.querySelector('[data-testid="role-pick-holdings"]')?.textContent).toBe(
      'Моє майно: Маяк · 120',
    );
  });

  it('shows no line when the seat owns nothing', () => {
    render([]);
    expect(host.querySelector('[data-testid="role-pick-holdings"]')).toBeNull();
  });
});
