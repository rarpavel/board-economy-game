// @vitest-environment jsdom
/**
 * Island plan I-A2: a «Моє майно» row picks its cell on the board, and the picked cell marks its row.
 * UI redesign S5 part 2: the own debt as a clay card v2.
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

const picks: number[] = [];
const sent: unknown[] = [];
const show = (s: MatchState, picked: number | null, onPick = true): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ManagePanel
          session={sessionOf(s)}
          send={(a) => sent.push(a)}
          onLeave={() => undefined}
          exitInMenu
          listAlways
          {...(onPick ? { onPickCell: (c: number) => void picks.push(c) } : {})}
          pickedCell={picked}
        />
      </I18nProvider>,
    ),
  );
const groupOf = (s: MatchState, g: string): number[] =>
  s.config.board.flatMap((d, i) => (d.kind === 'property' && d.group === g ? [i] : []));

describe('«Моє майно» ↔ board (island plan I-A2)', () => {
  it('picks the row’s cell from its name, own and other players’ rows alike', () => {
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    const [b0 = -1] = groupOf(probe, 'B');
    picks.length = 0;
    show(started({ [a0]: 0, [b0]: 1 }), null);
    const own = host.querySelector<HTMLButtonElement>(
      `[data-testid="property"] li[data-cell="${a0}"] .holding-pick`,
    );
    expect(own?.getAttribute('aria-pressed')).toBe('false');
    act(() => own?.click());
    act(() =>
      host
        .querySelector<HTMLInputElement>('[data-testid="holdings-whose"] input[value="1"]')
        ?.click(),
    );
    const other = host.querySelector<HTMLButtonElement>(
      `[data-testid="property-other"] li[data-cell="${b0}"] .holding-pick`,
    );
    act(() => other?.click());
    expect(picks).toEqual([a0, b0]);
  });

  it('marks the row of the cell picked on the board', () => {
    const probe = started({});
    const [a0 = -1, a1 = -1] = groupOf(probe, 'A');
    show(started({ [a0]: 0, [a1]: 0 }), a1);
    const row = (c: number): Element | null =>
      host.querySelector(`[data-testid="property"] li[data-cell="${c}"]`);
    expect(row(a1)?.getAttribute('data-picked')).toBe('true');
    expect(row(a1)?.querySelector('.holding-pick')?.getAttribute('aria-pressed')).toBe('true');
    expect(row(a0)?.hasAttribute('data-picked')).toBe(false);
  });

  it('keeps the name as text without a board to pick on', () => {
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    show(started({ [a0]: 0 }), null, false);
    expect(host.querySelector('.holding-pick')).toBeNull();
  });
});

describe('own debt card (UI redesign S5 part 2)', () => {
  it('shows the own debt as a clay card with progress, «Сплатити» and a guarded bankruptcy', () => {
    const probe = started({});
    const [a0 = -1] = groupOf(probe, 'A');
    const s = started({ [a0]: 0 });
    const debt = {
      kind: 'debt',
      debtor: 0,
      creditor: { kind: 'bank' },
      amount: 99_999,
      cause: 'tax',
      resume: { kind: 'postRoll' },
    };
    show({ ...s, interrupts: [debt] } as unknown as MatchState, null);
    const card = host.querySelector('[data-testid="debt"]');
    expect(card?.classList.contains('debt-card')).toBe(true);
    expect(card?.querySelector('.rib.clay h3')?.textContent).toMatch(/^Збери 99\s?999$/);
    const pay = [...(card?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === 'Сплатити',
    );
    expect(pay?.getAttribute('aria-disabled')).toBe('true');
    // Not enough to pay even after selling everything: bankruptcy is open, behind a second tap.
    const bankrupt = card?.querySelector<HTMLButtonElement>('.foot button');
    expect(bankrupt?.getAttribute('aria-disabled')).toBe('false');
    sent.length = 0;
    act(() => bankrupt?.click());
    expect(bankrupt?.textContent).toBe('Так, банкрутство');
    expect(sent).toEqual([]);
  });
});
