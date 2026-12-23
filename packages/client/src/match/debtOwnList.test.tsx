// @vitest-environment jsdom
/**
 * Clarity audit r2 H1: the own debt opens «Моє» even when another player's tab was open, and says why «Оголосити
 * банкрутство» is grey.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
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

const sent: unknown[] = [];
const show = (s: MatchState): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ManagePanel
          session={sessionOf(s)}
          send={(a) => sent.push(a)}
          onLeave={() => undefined}
          exitInMenu
          listAlways
        />
      </I18nProvider>,
    ),
  );
const groupOf = (s: MatchState, g: string): number[] =>
  s.config.board.flatMap((d, i) => (d.kind === 'property' && d.group === g ? [i] : []));

function inDebt(s: MatchState, cash: number, amount: number): MatchState {
  return {
    ...s,
    seats: s.seats.map((x) => (x.seat === 0 ? { ...x, cash } : x)),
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
}

describe('own debt and the holdings list (clarity audit r2 H1)', () => {
  it('switches back to «Моє» when the own debt starts', () => {
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    const [b0 = -1] = groupOf(probe, 'B');
    const s = started({ [a0]: 0, [b0]: 1 });
    show(s);
    act(() =>
      host
        .querySelector<HTMLInputElement>('[data-testid="holdings-whose"] input[value="1"]')
        ?.click(),
    );
    expect(host.querySelector('[data-testid="property-other"]')).not.toBeNull();
    show(inDebt(s, 4, 29));
    expect(host.querySelector('[data-testid="property-other"]')).toBeNull();
    expect(
      host.querySelector(`[data-testid="property"] li[data-cell="${a0}"] .holding-actions button`),
    ).not.toBeNull();
  });

  it('says when bankruptcy is possible, and what it does', () => {
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    show(inDebt(started({ [a0]: 0 }), 4, 29));
    const note = host.querySelector('[data-testid="debt-bankrupt-note"]');
    expect(note?.textContent).toBe('Можна, лише коли застава й продаж усього не покриють борг');
    show(inDebt(started({}), 0, 5000));
    expect(host.querySelector('[data-testid="debt-bankrupt-note"]')?.textContent).toBe(
      'Майно піде на аукціони, а ти дивитимешся партію до кінця',
    );
  });
});
