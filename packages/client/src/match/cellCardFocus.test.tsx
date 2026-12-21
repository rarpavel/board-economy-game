// @vitest-environment jsdom
/** Island plan I-A3: Enter in «План» moves focus into the cell card once; a later pick leaves focus where it is. */
import { createRulesetConfig } from '@rollisle/engine';
import { act, useEffect, useState } from 'react';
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

/** A board host that keeps `focusKey` like MatchScreen: back to 0 once the card took focus. */
function Host({ s, cell, request }: { s: State; cell: number; request: number }) {
  const [key, setKey] = useState(request);
  useEffect(() => setKey(request), [request]);
  return (
    <CellCard
      state={s}
      config={config}
      cell={cell}
      skin={null}
      you={0}
      atTop={false}
      focusKey={key}
      onFocused={() => setKey(0)}
    />
  );
}

const show = (cell: number, request: number): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <button type="button" data-testid="elsewhere">
          x
        </button>
        <Host s={state({})} cell={cell} request={request} />
      </I18nProvider>,
    ),
  );

describe('cell card focus (island plan I-A3)', () => {
  const [a0 = -1, a1 = -1] = groupA;

  it('takes focus on a request and not on a later change of cell', () => {
    show(a0, 1);
    expect(document.activeElement?.classList.contains('cell-card')).toBe(true);
    const elsewhere = host.querySelector<HTMLButtonElement>('[data-testid="elsewhere"]');
    act(() => elsewhere?.focus());
    show(a1, 1);
    expect(document.activeElement).toBe(elsewhere);
    show(a1, 2);
    expect(document.activeElement?.classList.contains('cell-card')).toBe(true);
  });

  it('leaves focus alone with no request', () => {
    show(a0, 0);
    expect(document.activeElement?.classList.contains('cell-card')).toBe(false);
  });
});
