// @vitest-environment jsdom
/** Island plan I-A3: «План» from the keyboard: focus outlines a cell, Enter opens its card; no ×2 timers on focus. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { PlanLayer } from './PlanLayer.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  board: [
    { kind: 'start' },
    { kind: 'property', group: 'A', indexInGroup: 0 },
    { kind: 'property', group: 'A', indexInGroup: 1 },
    { kind: 'property', group: 'A', indexInGroup: 2 },
    { kind: 'infra', infraIndex: 0 },
    { kind: 'event' },
  ],
  groups: { A: { price: 100, baseRent: 10, levelPrice: 100 } },
  groupRentMultiplier: 2,
  levelRentMultipliers: [5, 15, 40],
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  upgradeSaleBp: 5000,
  mortgageBp: 5000,
  jailFine: 50,
  passStartBonus: 200,
} as unknown as Config;

type Cell = State['cells'][number];
const state = {
  status: 'playing',
  round: 3,
  turn: { seat: 1 },
  seats: [
    { seat: 0, cash: 900, role: 'logist', status: 'active', position: 2, jailPasses: 0 },
    { seat: 1, cash: 1450, role: null, status: 'active', position: 2, jailPasses: 0 },
    { seat: 2, cash: 0, role: null, status: 'bankrupt', position: 0, jailPasses: 0 },
  ],
  cells: [null, 1, 1, 1, null, null].map(
    (owner, index) => ({ index, owner, level: index === 2 ? 1 : 0, mortgage: null }) as Cell,
  ),
  globalEvent: null,
} as unknown as State;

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

const previews: (number | null)[] = [];
const picks: number[] = [];
const render = (): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <button type="button" data-testid="outside">
          x
        </button>
        <PlanLayer
          state={state}
          config={config}
          you={0}
          timers={null}
          zapas={new Map()}
          skin={null}
          journal={[]}
          onPreview={(c) => previews.push(c)}
          onPick={(c) => picks.push(c)}
        />
      </I18nProvider>,
    ),
  );
const buttons = (): HTMLButtonElement[] => [
  ...host.querySelectorAll<HTMLButtonElement>('[data-testid="plan-field"] button'),
];

describe('«План» from the keyboard (island plan I-A3)', () => {
  it('previews the focused cell and lets it go when focus leaves the field', () => {
    previews.length = 0;
    render();
    act(() => buttons()[2]?.focus());
    act(() => buttons()[3]?.focus());
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="outside"]')?.focus());
    expect(previews).toEqual([2, 3, null]);
  });

  it('opens the cell on Enter (a button click)', () => {
    picks.length = 0;
    render();
    act(() => buttons()[4]?.click());
    expect(picks).toEqual([4]);
  });
});
