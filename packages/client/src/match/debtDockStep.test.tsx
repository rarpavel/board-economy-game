// @vitest-environment jsdom
/**
 * Scenario audit r4 group 7 H-1, M-4 (spec §25 З125): with the sum short, the bottom row of the own debt offers the
 * card's next step («Заставити «…» · +N») beside the grey «Сплатити», which large text on a phone scrolled out of view;
 * the card takes free focus to its sum, and focus that fell to the page after a step comes back to it.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    f(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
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

describe('the debt row offers the next step while the sum is short (r4 g7 H-1)', () => {
  it('step beside a grey «Сплатити»; it mortgages; with the sum in, only «Сплатити»', () => {
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    show(inDebt(started({ [a0]: 0 }), 4, 29));
    const step = host.querySelector<HTMLButtonElement>('[data-testid="debt-dock-step"]');
    expect(step?.textContent).toMatch(/^Заставити/);
    expect(step?.getAttribute('aria-disabled')).not.toBe('true');
    sent.length = 0;
    act(() => step?.click());
    expect(sent).toEqual([{ type: 'MORTGAGE', cell: a0 }]);
    show(inDebt(started({ [a0]: 0 }), 40, 29));
    expect(host.querySelector('[data-testid="debt-dock-step"]')).toBeNull();
  });
});

describe('the own debt takes free focus to its sum (r4 g7 M-4)', () => {
  it('free focus goes to the sum; after an own step, focus on the page comes back', () => {
    const probe = started({});
    const [a0 = -1, a1 = -1] = groupOf(probe, 'A');
    show(inDebt(started({ [a0]: 0, [a1]: 0 }), 4, 29));
    const heading = host.querySelector('[data-testid="debt"] h3 > span');
    expect(document.activeElement).toBe(heading);
    // The player's own step: its button goes away and focus falls to the page.
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="debt-dock-step"]')?.click());
    act(() => (document.activeElement as HTMLElement).blur());
    const next = inDebt(started({ [a0]: 0, [a1]: 0 }), 34, 29);
    show({ ...next, seq: next.seq + 1 } as MatchState);
    expect(document.activeElement?.textContent).toBe(heading?.textContent);
  });

  it('focus in a field elsewhere stays', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    show(inDebt(started({ [a0]: 0 }), 4, 29));
    expect(document.activeElement).toBe(input);
    input.remove();
  });
});
