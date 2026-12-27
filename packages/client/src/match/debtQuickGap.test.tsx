// @vitest-environment jsdom
/**
 * Clarity audit r4 L5 (spec §25 З421): after one quick step the debt card at once offers the next on the same button,
 * so a fast double tap used to mortgage a second cell the player did not choose.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { ManagePanel, QUICK_STEP_GAP_MS } from './ManagePanel.tsx';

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

describe('quick debt step ignores a fast second tap (clarity audit r4 L5, З421)', () => {
  it('a tap right after the step changed sends nothing; a later one sends the next step', () => {
    const probe = started({});
    const [a0 = -1, a1 = -1] = groupOf(probe, 'A');
    let clock = 1000;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => clock);
    try {
      const s = inDebt(started({ [a0]: 0, [a1]: 0 }), 0, 500);
      show(s);
      sent.length = 0;
      act(() => host.querySelector<HTMLButtonElement>('[data-testid="debt-step"]')?.click());
      expect(sent).toHaveLength(1);
      const first = (sent[0] as { cell: number }).cell;
      // The room took the mortgage: the same button now offers the other cell.
      const after = apply(s, { type: 'MORTGAGE', cell: first, by: 0 } as Omit<Action, 'seq'>);
      show(after);
      const step = (): HTMLButtonElement | null =>
        host.querySelector<HTMLButtonElement>('[data-testid="debt-step"]');
      expect(step()?.textContent).toMatch(/^Заставити /);
      clock += QUICK_STEP_GAP_MS - 100;
      act(() => step()?.click());
      expect(sent).toHaveLength(1);
      clock += 200;
      act(() => step()?.click());
      expect(sent).toHaveLength(2);
      expect((sent[1] as { cell: number }).cell).not.toBe(first);
    } finally {
      spy.mockRestore();
    }
  });
});
