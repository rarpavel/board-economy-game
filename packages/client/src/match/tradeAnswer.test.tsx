// @vitest-environment jsdom
/**
 * Clarity audit r3 M2, M3: the draft names what it asks for at the top, and an offer sent at the most cash allowed is
 * reported as such, so a refusal does not advise offering more.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { requestHintAction } from './hintAction.ts';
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

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** Types `value` into a React-controlled field. */
function type(input: HTMLInputElement | null | undefined, value: string): void {
  if (input == null) throw new Error('no field');
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const offers: { to: number; maxed: boolean }[] = [];
function openDraft(): Element | null {
  const session = sessionOf(started({ 1: 0, 3: 0, 4: 2 }));
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <TradePanel
          session={session}
          send={() => {}}
          onOffer={(to, maxed) => offers.push({ to, maxed })}
        />
      </I18nProvider>,
    ),
  );
  act(() => requestHintAction({ kind: 'trade', target: 2, cell: 4, cash: 0, give: null }));
  return host.querySelector('[data-testid="trade-draft"]');
}

const value = (draft: Element | null): number =>
  Number(
    (draft?.querySelector('[data-cell="4"]')?.textContent ?? '').split('·')[1]?.replace(/\D/g, ''),
  );

describe('trade draft and its answer (clarity audit r3 M2, M3)', () => {
  it('names the asked holding and its price above the lists', () => {
    const draft = openDraft();
    expect(draft?.querySelector('[data-testid="trade-picked"]')?.textContent).toMatch(
      new RegExp(`^Просиш: «.+» · ${value(draft)}$`),
    );
  });

  const sendAt = (delta: number): void => {
    const draft = openDraft();
    const max = Math.floor((value(draft) * 10000) / 6700);
    type(
      draft?.querySelector<HTMLInputElement>('[data-testid="trade-give-cash"]'),
      String(max + delta),
    );
    act(() => host.querySelector<HTMLButtonElement>('.trade-send')?.click());
  };

  it('reports an offer at the upper bound as maxed', () => {
    offers.length = 0;
    sendAt(0);
    expect(offers).toEqual([{ to: 2, maxed: true }]);
  });

  it('reports an offer below the upper bound as not maxed', () => {
    offers.length = 0;
    sendAt(-1);
    expect(offers).toEqual([{ to: 2, maxed: false }]);
  });
});
