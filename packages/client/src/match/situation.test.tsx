// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { situationOf } from './situation.ts';
import { Situation } from './Situation.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  board: [
    { kind: 'start' },
    { kind: 'property', group: 'A', indexInGroup: 0 },
    { kind: 'property', group: 'A', indexInGroup: 1 },
    { kind: 'property', group: 'A', indexInGroup: 2 },
    { kind: 'infra', infraIndex: 0 },
    { kind: 'property', group: 'B', indexInGroup: 0 },
    { kind: 'property', group: 'B', indexInGroup: 1 },
    { kind: 'property', group: 'B', indexInGroup: 2 },
  ],
  groups: {
    A: { price: 100, baseRent: 10, levelPrice: 100 },
    B: { price: 150, baseRent: 15, levelPrice: 150 },
  },
  groupRentMultiplier: 2,
  levelRentMultipliers: [5, 15, 40],
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  deck: [],
  upgradeSaleBp: 5000,
  mortgageBp: 5000,
  jailFine: 50,
  limitMin: 40,
  roles: { logist: { id: 'logist' } },
} as unknown as Config;

type Cell = State['cells'][number];
const owned = (owners: (number | null)[]): Cell[] =>
  owners.map((owner, index) => ({ index, owner, level: 0, mortgage: null }) as Cell);

const state = (owners: (number | null)[]): State =>
  ({
    status: 'playing',
    round: 2,
    seats: [
      { seat: 0, cash: 900, role: 'logist', status: 'active' },
      { seat: 1, cash: 1450, role: 'logist', status: 'active' },
      { seat: 2, cash: 5000, role: null, status: 'bankrupt' },
    ],
    cells: owned(owners),
    interrupts: [],
    globalEvent: null,
  }) as unknown as State;

describe('situationOf (texts §4.6)', () => {
  it('counts group cells, finds the closest group at 2 of 3, places by capital among active seats', () => {
    const s = situationOf(state([null, 1, 1, 0, 1, 1, null, null]), config, 1);
    expect(s).toMatchObject({
      cash: 1450,
      objects: 3,
      group: { id: 'A', k: 2 },
      place: 1,
      players: 2,
    });
  });

  it('no group with 2 of 3 → none; a lower capital → place 2', () => {
    const s = situationOf(state([null, 1, null, null, null, 1, null, null]), config, 0);
    expect(s).toMatchObject({ objects: 0, group: null, place: 2, players: 2 });
  });
});

describe('«Твоя ситуація» cards', () => {
  it('walks three cards with the numbers and closes on «Готово»', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Situation
            state={state([null, 1, 1, 0, 1, null, null, null])}
            config={config}
            seat={1}
            clockMs={12 * 60000 + 5000}
            skin={null}
          />
        </I18nProvider>,
      ),
    );
    const text = (): string | null | undefined =>
      host.querySelector('[data-testid=situation-text]')?.textContent;
    const next = (): void =>
      act(() => host.querySelector<HTMLButtonElement>('.card-actions button:last-child')?.click());
    expect(host.querySelector('h2')?.textContent).toBe('Ти граєш за Бота 2.');
    expect(text()).toMatch(/^Роль: .+\. Готівка .*1.?450, 2 об'єкти\.$/u);
    next();
    expect(text()).toBe('Найближча група: A, 2 з 3. Наступні 2 ходи таймер у тебе подвійний.');
    next();
    expect(text()).toBe('Раунд 2, годинник 12:05 з 40:00. Місце 1 з 2.');
    next();
    expect(host.querySelector('[data-testid=situation]')).toBeNull();
    act(() => root.unmount());
    host.remove();
  });
});
