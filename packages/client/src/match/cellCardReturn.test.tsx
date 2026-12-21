// @vitest-environment jsdom
/** Re-audit r2 island 2 M9: a card opened from «План» gives focus back to the cell's button when it goes away. */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { CellCard } from './CellCard.tsx';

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

const show = (open: boolean, cell: number): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <button type="button" data-testid="plan-cell">
          x
        </button>
        <button type="button" data-testid="elsewhere">
          y
        </button>
        {open && (
          <CellCard
            state={state({})}
            config={config}
            cell={cell}
            skin={null}
            you={0}
            atTop={false}
            focusKey={1}
          />
        )}
      </I18nProvider>,
    ),
  );

describe('cell card focus return (re-audit r2 island 2 M9)', () => {
  const [a0 = -1] = groupA;
  const button = (id: string): HTMLButtonElement | null =>
    host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);

  it('goes back to the button it came from when the card closes', () => {
    show(false, a0);
    act(() => button('plan-cell')?.focus());
    show(true, a0);
    expect(document.activeElement?.classList.contains('cell-card')).toBe(true);
    show(false, a0);
    expect(document.activeElement).toBe(button('plan-cell'));
  });

  it('leaves focus that moved elsewhere alone', () => {
    show(false, a0);
    act(() => button('plan-cell')?.focus());
    show(true, a0);
    act(() => button('elsewhere')?.focus());
    show(false, a0);
    expect(document.activeElement).toBe(button('elsewhere'));
  });
});
