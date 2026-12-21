// @vitest-environment jsdom
/**
 * Re-audit r3 u2 M4, u3 L5: the match sheet stays non-modal on the inline Sheet (the board and the dock stay live
 * under it), but it is a named region, Esc puts it away, opening it from the dock moves focus to its open tab, and on
 * a short phone one's own roll closes it so the island shows the walk.
 */
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { MatchSheet, type SheetTabId } from './MatchSheet.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const config = {
  board: [{ kind: 'start' }],
  groups: {},
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  jailFine: 50,
  redeemFeeBp: 1000,
  upgradeSaleBp: 5000,
} as unknown as Config;

const stateAt = (rolls: number, seat = 0): State =>
  ({
    status: 'playing',
    seats: [0, 1].map((s) => ({ seat: s, cash: 1500, role: null, status: 'active' })),
    cells: [{ index: 0, owner: null, level: 0, mortgage: null, builtAtGlobalTurn: null }],
    interrupts: [],
    turn: { seat, phase: 'preRoll', rollsThisTurn: rolls, lastRoll: null, turnId: 7 },
  }) as unknown as State;

let host: HTMLDivElement;
let root: Root;
let closes = 0;
let setOuter: (s: State) => void = () => undefined;
let openOuter: (t: SheetTabId | null) => void = () => undefined;

function Page({ initial }: { initial: State }) {
  const [state, setState] = useState(initial);
  const [tab, setTab] = useState<SheetTabId | null>(null);
  setOuter = setState;
  openOuter = setTab;
  return (
    <>
      <button type="button" data-testid="dock-property" onClick={() => setTab('property')}>
        Майно
      </button>
      <MatchSheet
        state={state}
        config={config}
        me={0}
        control={{
          open: tab !== null,
          tab: tab ?? 'property',
          onOpen: setTab,
          onClose: () => {
            closes += 1;
            setTab(null);
          },
        }}
      >
        <p>panel</p>
      </MatchSheet>
    </>
  );
}

beforeEach(() => {
  closes = 0;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (s: State): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Page initial={s} />
      </I18nProvider>,
    ),
  );
const sheet = (): HTMLElement | null => host.querySelector('[data-testid="match-sheet"]');
const esc = (): void =>
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });

describe('match sheet: region, Esc, focus (re-audit r3 u2 M4)', () => {
  it('is a named region, not a dialog', () => {
    render(stateAt(0));
    expect(sheet()?.getAttribute('role')).toBe('region');
    expect(sheet()?.getAttribute('aria-label')).toBe('Майно і налаштування');
    expect(sheet()?.hasAttribute('aria-modal')).toBe(false);
  });

  it('opened from the dock, focus goes to its open tab; Esc closes it and focus goes back to the slot', () => {
    render(stateAt(0));
    const slot = host.querySelector<HTMLButtonElement>('[data-testid="dock-property"]');
    slot?.focus();
    act(() => slot?.click());
    expect(sheet()?.hidden).toBe(false);
    const tab = document.activeElement;
    expect(tab?.getAttribute('role')).toBe('tab');
    expect(tab?.getAttribute('aria-selected')).toBe('true');
    esc();
    expect(sheet()?.hidden).toBe(true);
    expect(document.activeElement).toBe(slot);
  });

  it('Esc does nothing while the sheet is closed or another layer took it', () => {
    render(stateAt(0));
    esc();
    expect(closes).toBe(0);
    act(() => openOuter('journal'));
    const taken = (e: KeyboardEvent): void => e.preventDefault();
    document.addEventListener('keydown', taken, { capture: true });
    esc();
    document.removeEventListener('keydown', taken, { capture: true });
    expect(sheet()?.hidden).toBe(false);
  });
});

describe('own roll closes the sheet on a short phone (re-audit r3 u3 L5)', () => {
  const height = window.innerHeight;
  afterEach(() => {
    Object.defineProperty(window, 'innerHeight', { value: height, configurable: true });
  });

  it('below 700 px the own roll closes it; someone else’s roll does not', () => {
    Object.defineProperty(window, 'innerHeight', { value: 640, configurable: true });
    render(stateAt(0));
    act(() => openOuter('property'));
    act(() => setOuter(stateAt(1, 1)));
    expect(sheet()?.hidden).toBe(false);
    act(() => setOuter(stateAt(1, 0)));
    expect(sheet()?.hidden).toBe(true);
  });

  it('from 700 px it stays open', () => {
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
    render(stateAt(0));
    act(() => openOuter('property'));
    act(() => setOuter(stateAt(1, 0)));
    expect(sheet()?.hidden).toBe(false);
  });
});

describe('Esc stays the board’s when focus is elsewhere (re-audit r3 line E review)', () => {
  it('focus outside the sheet and its slot: Esc leaves the sheet open and the event untouched', () => {
    render(stateAt(0));
    act(() => openOuter('property'));
    const other = document.createElement('button');
    document.body.append(other);
    other.focus();
    const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => {
      other.dispatchEvent(e);
    });
    other.remove();
    expect(e.defaultPrevented).toBe(false);
    expect(sheet()?.hidden).toBe(false);
  });
});
