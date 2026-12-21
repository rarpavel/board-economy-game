// @vitest-environment jsdom
/** Audit r2 i2 L5: the desktop cell card floats over the board's edge with a close button; the slot card keeps its own. */
import { createRulesetConfig } from '@rollisle/engine';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const show = (props: { onClose?: () => void; floating?: boolean; atTop?: boolean }): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <CellCard
          state={state({})}
          config={config}
          cell={groupA[0] ?? 1}
          skin={null}
          you={0}
          atTop={props.atTop ?? false}
          {...props}
        />
      </I18nProvider>,
    ),
  );

describe('cell card close (audit r2 i2 L5)', () => {
  it('floats at the board edge with a close button that puts it away', () => {
    const onClose = vi.fn();
    show({ onClose, floating: true, atTop: true });
    const card = host.querySelector('.cell-card');
    expect(card?.classList.contains('at-top')).toBe(true);
    expect(card?.classList.contains('in-slot')).toBe(false);
    const close = host.querySelector<HTMLButtonElement>('.cell-card > button');
    expect(close?.getAttribute('aria-label')).toBe('Закрити');
    act(() => close?.click());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('sits in the slot when it has a close button and does not float', () => {
    show({ onClose: () => undefined });
    expect(host.querySelector('.cell-card')?.classList.contains('in-slot')).toBe(true);
  });

  it('has no close button without onClose', () => {
    show({});
    expect(host.querySelector('.cell-card')?.classList.contains('at-bottom')).toBe(true);
    expect(host.querySelector('.cell-card > button')).toBeNull();
  });
});
