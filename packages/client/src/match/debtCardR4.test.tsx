// @vitest-environment jsdom
/**
 * Clarity audit r4 M1–M3 (spec §25 З230–З232, D490–D492): bankruptcy asks in its own window and a double tap does not
 * end the match; a debt that even all the property cannot cover says so; a short screen keeps the shortfall, the timer
 * and «Сплатити» in a row of their own.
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

const button = (label: string): HTMLButtonElement | undefined =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === label);

describe('bankruptcy asks in its own window (D490)', () => {
  it('a quick second tap sends nothing; «Скасувати» closes; a later «Так» sends', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    show(inDebt(started({}), 0, 5000));
    sent.length = 0;
    act(() => host.querySelector<HTMLButtonElement>('.foot button')?.click());
    expect(document.querySelector('[data-testid="bankrupt-confirm"]')?.textContent).toContain(
      'Оголосити банкрутство?',
    );
    now += 200;
    act(() =>
      document
        .querySelector<HTMLButtonElement>('[data-testid="bankrupt-confirm-confirm"]')
        ?.click(),
    );
    expect(sent).toEqual([]);
    act(() =>
      document.querySelector<HTMLButtonElement>('[data-testid="bankrupt-confirm-cancel"]')?.click(),
    );
    expect(host.querySelector('.foot button')?.textContent).toBe('Оголосити банкрутство');
    act(() => host.querySelector<HTMLButtonElement>('.foot button')?.click());
    now += 800;
    act(() =>
      document
        .querySelector<HTMLButtonElement>('[data-testid="bankrupt-confirm-confirm"]')
        ?.click(),
    );
    expect(sent).toEqual([{ type: 'DECLARE_BANKRUPTCY' }]);
    vi.restoreAllMocks();
  });
});

describe('a debt that cannot be covered says so (D491)', () => {
  it('names the total, and the mortgage is no longer the main button', () => {
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    show(inDebt(started({ [a0]: 0 }), 4, 5000));
    expect(host.querySelector('[data-testid="debt-hopeless"]')?.textContent).toMatch(
      /^Навіть з усім майном вийде \d+ з 5\s?000\. Лишається обмін або банкрутство$/,
    );
    expect(host.querySelector('[data-testid="debt-step"]')?.className).not.toContain('primary');
  });
  it('says nothing when the property covers the debt', () => {
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    show(inDebt(started({ [a0]: 0 }), 4, 29));
    expect(host.querySelector('[data-testid="debt-hopeless"]')).toBeNull();
  });
});

describe('a row with the shortfall, the timer and «Сплатити» (D492)', () => {
  it('is there for the CSS to show on a short screen; it pays once the sum is there', () => {
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    show(inDebt(started({ [a0]: 0 }), 4, 29));
    const dock = host.querySelector('[data-testid="debt-dock"]');
    expect(dock?.textContent).toContain('Бракує 25');
    expect(dock?.querySelector('button')?.getAttribute('aria-disabled')).toBe('true');
    show(inDebt(started({ [a0]: 0 }), 40, 29));
    sent.length = 0;
    act(() => host.querySelector<HTMLButtonElement>('[data-testid="debt-dock"] button')?.click());
    expect(sent).toEqual([{ type: 'DEBT_PAY' }]);
    expect(button('Сплатити')).toBeDefined();
  });
});
