// @vitest-environment jsdom
/**
 * Clarity audit r4 M4, M5 (spec §25 З233, З234; D493, D494): after a bankruptcy the bankrupt's «Майно» says where the
 * property went, and the creditor's line says how much of the debt came and whether auctions may bring the rest.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { bankruptLine } from './bankruptCredit.ts';
import { ManagePanel } from './ManagePanel.tsx';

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

const show = (s: MatchState): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ManagePanel
          session={sessionOf(s)}
          send={() => undefined}
          onLeave={() => undefined}
          exitInMenu
          listAlways
        />
      </I18nProvider>,
    ),
  );

/** Seat 0 owes `amount` of rent to seat 1 with `cash` in hand and `cells` owned, then declares bankruptcy. */
function bankruptcy(cash: number, amount: number, cells: number[]) {
  const owners = Object.fromEntries(cells.map((c) => [c, 0 as SeatId]));
  const s0 = started(owners);
  const s = {
    ...s0,
    seats: s0.seats.map((x) => (x.seat === 0 ? { ...x, cash } : x)),
    interrupts: [
      {
        kind: 'debt',
        debtor: 0,
        creditor: { kind: 'player', seat: 1 },
        amount,
        cause: 'rent',
        resume: { kind: 'postRoll' },
      },
    ],
  } as unknown as MatchState;
  const r = reduce(s, { type: 'DECLARE_BANKRUPTCY', by: 0, seq: s.seq + 1 } as unknown as Action);
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe('after a bankruptcy (clarity audit r4 M4, M5)', () => {
  it("the bankrupt's empty «Майно» says the property went to auctions", () => {
    const r = bankruptcy(10, 400, []);
    show(r.state);
    expect(host.querySelector('[data-testid="manage-out"]')?.textContent).toBe(
      'Ти поза грою, майно пішло на аукціони',
    );
  });

  it('the creditor gets the cash first, then the BANKRUPT event (the line can count it)', () => {
    const probe = started({});
    const lots = probe.config.board.flatMap((d, i) =>
      d.kind === 'property' && d.group === 'A' ? [i] : [],
    );
    const r = bankruptcy(57, 384, lots);
    const types = r.events.map((e) => e.type);
    const paid = r.events.find(
      (e) => e.type === 'MONEY' && e.payload.cause === 'bankruptcy' && e.payload.to === 1,
    );
    expect(paid?.type === 'MONEY' && paid.payload.amount).toBe(57);
    expect(types.indexOf('MONEY')).toBeLessThan(types.indexOf('BANKRUPT'));
    const liquidating = r.state.interrupts.some((x) => x.kind === 'liquidation' && x.debtor === 0);
    expect(liquidating).toBe(true);
    // A declared bankruptcy does not settle the debt first, so the owed sum is still known when BANKRUPT plays.
    expect(types).not.toContain('DEBT_SETTLED');
    expect(bankruptLine(384, 57, liquidating)).toEqual({
      text: 'ui.debt.bankruptToYou',
      rest: 'ui.debt.restAuctions',
    });
  });

  it('picks the line by what came and what is left to auction', () => {
    expect(bankruptLine(384, 57, false)).toEqual({
      text: 'ui.debt.bankruptToYou',
      rest: 'ui.debt.restLost',
    });
    expect(bankruptLine(384, 384, true)).toEqual({ text: 'ui.log.bankrupt', rest: null });
    expect(bankruptLine(undefined, 0, true)).toEqual({ text: 'ui.log.bankrupt', rest: null });
  });
});
