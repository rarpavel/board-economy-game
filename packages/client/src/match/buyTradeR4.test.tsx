// @vitest-environment jsdom
/**
 * Clarity audit r4 M6, M7, M8 (spec §25 З235–З237, D495–D497): short of money, the way to it is a button that opens
 * «Моє майно»; while the player's own trade draft or offer is open, «Кинути» is secondary; a trade that completes
 * someone else's group says what that means.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { ActionBar } from './ActionBar.tsx';
import { onHintAction, requestHintAction, type HintAction } from './hintAction.ts';
import { TradePanel } from './TradePanel.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function apply(s: MatchState | null, a: Omit<Action, 'seq'>): MatchState {
  const r = reduce(s as MatchState, { ...a, seq: (s?.seq ?? 0) + 1 } as Action);
  if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
  return r.state;
}

/** A 3-seat match after the role pick, seat 0 to move, with `owners` (cell → seat) set. */
function started(owners: Readonly<Record<number, SeatId>>): MatchState {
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
  return {
    ...s,
    cells: s.cells.map((c) =>
      owners[c.index] === undefined ? c : { ...c, owner: owners[c.index] as SeatId },
    ),
  };
}

function sessionOf(s: MatchState): RoomSession {
  const base = emptySession('m');
  return {
    ...base,
    welcome: { seat: 0, config: s.config as unknown as Config },
    state: project(s, { kind: 'seat', seat: 0 }) as unknown as State,
  } as unknown as RoomSession;
}

type Phase = 'preRoll' | 'awaitBuy' | 'postRoll';

/** Seat 1 on its own turn, standing on a free property it can afford. */
const session = (phase: Phase): RoomSession =>
  ({
    ...emptySession('m'),
    welcome: {
      seat: 1,
      config: {
        board: [{ kind: 'start' }, { kind: 'property', group: 'A', indexInGroup: 0 }],
        groups: { A: { price: 60, baseRent: 2, levelPrice: 50 } },
        infra: { price: 200, rentByCount: [25, 50, 100, 200] },
        levelRentMultipliers: [5, 15, 45],
      },
    },
    state: {
      seq: 5,
      status: 'playing',
      round: 2,
      turn: { seat: 1, phase, pendingExtraRoll: false, rollsThisTurn: 1, turnId: 3 },
      interrupts: [],
      cardChoice: null,
      seats: [{ seat: 1, cash: 1000, position: 1, jail: null }],
      cells: [{ owner: null }, { owner: null }],
    },
    // A deadline that waits on the player, so «Завершити хід» is a button (not the room's auto-end).
    timers: {
      type: 'timers',
      seq: 5,
      clockMs: 0,
      limitMs: 3_600_000,
      deadlines: [{ scope: 'turnStep', seat: 1, msLeft: 30_000 }],
    },
  }) as unknown as RoomSession;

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

function bar(s: RoomSession, tradeDraft = false): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ActionBar session={s} send={() => {}} tradeDraft={tradeDraft} />
      </I18nProvider>,
    ),
  );
}

const rollButton = (): HTMLButtonElement | undefined =>
  [...host.querySelectorAll('button')].find(
    (b) => b.textContent?.trim().startsWith('Кинути') === true,
  );

describe('clarity audit r4 M6: short of money for the purchase', () => {
  it('shows a button that opens «Моє майно»', () => {
    const s = session('awaitBuy');
    const poor = {
      ...s,
      state: { ...s.state, seats: [{ seat: 1, cash: 50, position: 1, jail: null }] },
    } as unknown as RoomSession;
    bar(poor);
    const got: HintAction[] = [];
    const off = onHintAction((a) => got.push(a));
    const short = host.querySelector<HTMLButtonElement>('[data-testid="buy-short"]');
    expect(short?.tagName).toBe('BUTTON');
    expect(short?.textContent).toBe('Бракує 10 · Заставити або продати');
    act(() => short?.click());
    off();
    expect(got).toEqual([{ kind: 'property', cell: null, from: 'card' }]);
  });

  it('has no such button when the money is there', () => {
    bar(session('awaitBuy'));
    expect(host.querySelector('[data-testid="buy-short"]')).toBeNull();
  });
});

describe('clarity audit r4 M7: «Кинути» while trading', () => {
  it('is primary with no trade open', () => {
    bar(session('preRoll'));
    expect(rollButton()?.className).toContain('rl-cta');
  });

  it('is secondary while a draft is open', () => {
    bar(session('preRoll'), true);
    expect(rollButton()?.className.split(' ')).toContain('rl-btn2');
    expect(rollButton()?.className).not.toContain('rl-cta');
  });

  it("is secondary while the player's own offer waits", () => {
    const s = session('preRoll');
    const offering = {
      ...s,
      state: { ...s.state, trades: { 7: { id: 7, from: 1, to: 0 } } },
    } as unknown as RoomSession;
    bar(offering);
    expect(rollButton()?.className.split(' ')).toContain('rl-btn2');
    expect(rollButton()?.className).not.toContain('rl-cta');
  });
});

describe("clarity audit r4 M8: a trade that completes someone else's group", () => {
  const draftFor = (
    owners: Readonly<Record<number, SeatId>>,
    give: number | null,
    cell: number | null,
  ) => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <TradePanel session={sessionOf(started(owners))} send={() => {}} />
        </I18nProvider>,
      ),
    );
    act(() => requestHintAction({ kind: 'trade', target: 2, cell, cash: 0, give }));
    return host.querySelector('[data-testid="trade-draft"] .trade-warn');
  };

  it("says what a full group in the other's hands means", () => {
    // Seat 2 holds two of group A; giving the third completes it.
    expect(draftFor({ 1: 2, 3: 2, 4: 0 }, 4, null)?.textContent).toBe(
      'Обмін дасть: 3 · повна група Обережно: зможе будувати, і рента там зросте',
    );
  });

  it("adds nothing when the full group is the viewer's own", () => {
    expect(draftFor({ 1: 0, 3: 0, 4: 2 }, null, 4)?.textContent).toBe(
      'Обмін дасть: 1 · повна група',
    );
  });

  it("adds nothing when the trade breaks the other's group", () => {
    // Seat 2 holds all of group A; asking for one cell breaks it.
    expect(draftFor({ 1: 2, 3: 2, 4: 2 }, null, 4)?.textContent).toBe(
      'Обмін дасть: 3 · повна група',
    );
  });
});
