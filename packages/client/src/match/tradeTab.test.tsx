// @vitest-environment jsdom
/**
 * Spec §25 З701: the «Обмін» tab of a wide screen is the draft itself. Shown empty, it opens a draft to the first
 * person; a draft left untouched goes with the tab, a filled one waits; an emptied tab is left through `onRest`.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { TradePanel } from './TradePanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function apply(s: MatchState | null, a: Omit<Action, 'seq'>): MatchState {
  const r = reduce(s as MatchState, { ...a, seq: (s?.seq ?? 0) + 1 } as Action);
  if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
  return r.state;
}

/** A 3-seat match after the role pick, seat 0 to move; seat 0 owns cell 1, seat 2 owns cell 4. */
function started(): MatchState {
  const config = createRulesetConfig(40, 3);
  let s = apply(null, {
    type: 'SYS_START',
    by: 'system',
    config,
    settings: {
      turnTimerSec: 30,
      reserveSec: 60,
      matchLimitMin: 40,
      auctionSec: 10,
      rolePickSec: 10,
      tradeTtlSec: 30,
      tradeCooldownSec: 20,
      debtTimerSec: 45,
      matchClockStepCapSec: 12,
      firstAuctionSec: 10,
    },
    seatOrder: ['p0', 'p1', 'p2'],
    deckOrder: config.deck.map((c) => c.id),
    globalMiniOrder: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
  } as Omit<Action, 'seq'>);
  const offers = {
    0: ['logist', 'auctioneer'],
    1: ['traveler', 'auctioneer'],
    2: ['financier', 'auctioneer'],
  };
  s = apply(s, { type: 'SYS_ROLE_OFFERS', by: 'system', offers } as Omit<Action, 'seq'>);
  s = apply(s, {
    type: 'SYS_ROLE_RESOLVE',
    by: 'system',
    randomPicks: { 0: 'logist', 1: 'traveler', 2: 'financier' },
    freeOrder: ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'],
  } as Omit<Action, 'seq'>);
  const owners: Readonly<Record<number, SeatId>> = { 1: 0, 4: 2 };
  return {
    ...s,
    cells: s.cells.map((c) =>
      owners[c.index] === undefined ? c : { ...c, owner: owners[c.index] as SeatId },
    ),
  };
}

function sessionOf(s: MatchState): RoomSession {
  return {
    ...emptySession('m'),
    welcome: { seat: 0, config: s.config as unknown as Config },
    state: project(s, { kind: 'seat', seat: 0 }) as unknown as State,
    // Seat 1 is a bot; seat 2 is the first person.
    players: [
      { seat: 0, nick: 'Ілля' },
      { seat: 2, nick: 'Соня' },
    ],
  } as unknown as RoomSession;
}

let host: HTMLDivElement;
let root: Root;
const onRest = vi.fn();
const onDraft = vi.fn();
beforeEach(() => {
  onRest.mockReset();
  onDraft.mockReset();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const show = (shown: boolean | null, state: MatchState = started()): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <TradePanel
          session={sessionOf(state)}
          send={() => {}}
          onDraft={onDraft}
          {...(shown === null ? {} : { tab: { shown, onRest } })}
        />
      </I18nProvider>,
    ),
  );
const draft = (): Element | null => host.querySelector('[data-testid="trade-draft"]');
const button = (name: string): HTMLButtonElement => {
  const b = [...host.querySelectorAll('button')].find(
    (x) => (x.getAttribute('aria-label') ?? x.textContent?.trim()) === name,
  );
  if (b === undefined) throw new Error(`no button «${name}»`);
  return b;
};

describe('the «Обмін» tab', () => {
  it('opens a draft to the first person as soon as it is shown', () => {
    show(false);
    expect(draft()).toBeNull();
    show(true);
    // Without the screen's names a seat is its number: seat 2 is «3».
    expect(draft()?.querySelector('input:checked')?.closest('label')?.textContent).toBe('3');
    expect(onRest).not.toHaveBeenCalled();
  });

  it('opens it when the match starts under the shown tab', () => {
    show(true, { ...started(), status: 'rolePick' } as MatchState);
    expect(draft()).toBeNull();
    show(true);
    expect(draft()).not.toBeNull();
  });

  it('counts as a trade begun only with something in it', () => {
    show(false);
    show(true);
    expect(onDraft).not.toHaveBeenCalledWith(true);
    act(() => draft()?.querySelector<HTMLElement>('[data-cell="1"]')?.click());
    expect(onDraft).toHaveBeenLastCalledWith(true);
  });

  it('drops an untouched draft with the tab', () => {
    show(false);
    show(true);
    show(false);
    expect(draft()).toBeNull();
    expect(onRest).not.toHaveBeenCalled();
  });

  it('keeps a draft with something in it while the tab is away', () => {
    show(false);
    show(true);
    act(() => draft()?.querySelector<HTMLElement>('[data-cell="1"]')?.click());
    show(false);
    expect(draft()).not.toBeNull();
    show(true);
    expect(draft()?.querySelector('[data-cell="1"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('is left once its draft is closed, and does not open another by itself', () => {
    show(false);
    show(true);
    act(() => button('Скасувати').click());
    expect(draft()).toBeNull();
    expect(onRest).toHaveBeenCalledTimes(1);
    expect(onRest).toHaveBeenCalledWith(true);
  });

  it('opens nothing in the last round and says why', () => {
    const last = { ...started(), lastRound: true } as MatchState;
    show(false, last);
    show(true, last);
    expect(draft()).toBeNull();
    expect(host.querySelector('#trades-closed')).not.toBeNull();
    expect(onRest).not.toHaveBeenCalled();
  });

  it('leaves the phone as it was: no tab, no draft by itself', () => {
    show(null);
    expect(draft()).toBeNull();
    expect(button('Обмін')).toBeTruthy();
  });
});
