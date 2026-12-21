// @vitest-environment jsdom
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { CellCard } from './CellCard.tsx';
import { onCellAction, type CellAction } from './cellAction.ts';
import { onHintAction, type HintAction } from './hintAction.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = createRulesetConfig(40, 4) as unknown as Config;
const groupA = config.board.flatMap((d, i) =>
  d.kind === 'property' && d.group === 'A' ? [i] : [],
);
type Cell = State['cells'][number];

function state(owned: Record<number, Record<string, unknown>>, over = {}): State {
  return {
    status: 'playing',
    seq: 1,
    round: 3,
    globalTurn: 10,
    lastRound: false,
    seats: [0, 1].map((seat) => ({
      seat,
      cash: 1000,
      role: null,
      status: 'active',
      position: 0,
      fairDiscountThisTurn: false,
      upgradeDiscountToken: 0,
    })),
    cells: config.board.map(
      (_, index) =>
        ({
          index,
          owner: null,
          level: 0,
          mortgage: null,
          builtAtGlobalTurn: null,
          ...owned[index],
        }) as Cell,
    ),
    interrupts: [],
    cardChoice: null,
    globalEvent: null,
    current: 0,
    ...over,
  } as unknown as State;
}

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

const show = (s: State, cell: number, you: number | null = 0): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <CellCard state={s} config={config} cell={cell} skin={null} you={you} atTop={false} />
      </I18nProvider>,
    ),
  );
const buttons = (): string[] =>
  [...host.querySelectorAll('.cell-actions button')].map((b) => b.textContent ?? '');

describe('cell card actions (UI redesign S5, island plan I-A1)', () => {
  const [a0 = -1, a1 = -1] = groupA;

  it('offers one more level on a full group and mortgage, asking the panels through the stores', () => {
    const all = Object.fromEntries(groupA.map((c) => [c, { owner: 0 }]));
    show(state(all), a0);
    expect(buttons()).toEqual(['Додати рівень', expect.stringMatching(/^Заставити · \+/)]);
    const hints: HintAction[] = [];
    const cells: CellAction[] = [];
    const off = [onHintAction((a) => hints.push(a)), onCellAction((a) => cells.push(a))];
    const [build, mortgage] = host.querySelectorAll<HTMLButtonElement>('.cell-actions button');
    act(() => build?.click());
    act(() => mortgage?.click());
    off.forEach((f) => f());
    expect(hints).toEqual([{ kind: 'build', cell: a0, from: 'card' }]);
    expect(cells).toEqual([{ kind: 'mortgage', cell: a0 }]);
  });

  it('asks for someone else’s cell with «Хочу це», not in the last round, nothing for a spectator', () => {
    show(state({ [a1]: { owner: 1 } }), a1);
    const hints: HintAction[] = [];
    const off = onHintAction((a) => hints.push(a));
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="cell-want"]')?.click());
    off();
    expect(hints).toEqual([
      { kind: 'trade', target: 1, cell: a1, cash: 0, give: null, from: 'card' },
    ]);
    show(state({ [a1]: { owner: 1 } }, { lastRound: true }), a1);
    expect(buttons()).toEqual([]);
    show(state({ [a1]: { owner: 1 } }), a1, null);
    expect(buttons()).toEqual([]);
  });

  it('offers nothing on a free cell or while another seat’s debt holds management', () => {
    show(state({}), a0);
    expect(buttons()).toEqual([]);
    show(
      state({ [a0]: { owner: 0 } }, { interrupts: [{ kind: 'debt', debtor: 1, amount: 50 }] }),
      a0,
    );
    expect(buttons()).toEqual([]);
  });
});
