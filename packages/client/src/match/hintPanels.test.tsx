// @vitest-environment jsdom
/**
 * Issue 96 (spec 96-ledger-hints, client criterion): the buttons of the L04 and L06 hints open the panels filled.
 * L04 «Запропонувати» → a trade draft to the third owner asking for the missing holding, with the offered cash;
 * L06 «Будувати» → the build basket with one level on the named cell. The state is a real engine state projected
 * for seat 0, with ownership set the way the room's hint triggers see it.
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
import { ManagePanel } from './ManagePanel.tsx';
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
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

// Group A = cells 1, 3, 4 (engine config, spec §2).
describe('hint buttons open the panels filled (issue 96)', () => {
  it('L04: a draft to the third owner asking for the missing holding, with the offered cash', () => {
    const session = sessionOf(started({ 1: 0, 3: 0, 4: 2 }));
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <TradePanel session={session} send={() => {}} />
        </I18nProvider>,
      ),
    );
    expect(host.querySelector('[data-testid="trade-draft"]')).toBeNull();
    act(() => requestHintAction({ kind: 'trade', target: 2, cell: 4, cash: 180, give: null }));

    const draft = host.querySelector('[data-testid="trade-draft"]');
    expect(draft).not.toBeNull();
    const to = draft?.querySelector<HTMLInputElement>('[role="radiogroup"] input:checked');
    expect(to?.closest('label')?.textContent).toBe('3');
    const [give, get] = [...(draft?.querySelectorAll('fieldset') ?? [])];
    expect(get?.querySelector('[data-cell="4"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(give?.querySelector('[aria-pressed="true"][data-cell]')).toBeNull();
    expect(
      (draft?.querySelector('[data-testid="trade-give-cash"]') as HTMLInputElement).value,
    ).toBe('180');
    expect((draft?.querySelector('[data-testid="trade-get-cash"]') as HTMLInputElement).value).toBe(
      '0',
    );
  });

  it('L04 «обмін»: the draft gives the named holding instead of cash', () => {
    const session = sessionOf(started({ 1: 0, 3: 0, 4: 2, 9: 0 }));
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <TradePanel session={session} send={() => {}} />
        </I18nProvider>,
      ),
    );
    act(() => requestHintAction({ kind: 'trade', target: 2, cell: 4, cash: 0, give: 9 }));
    const draft = host.querySelector('[data-testid="trade-draft"]');
    const [give, get] = [...(draft?.querySelectorAll('fieldset') ?? [])];
    expect(give?.querySelector('[data-cell="9"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(get?.querySelector('[data-cell="4"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('L06: the basket opens with one level on the named cell', () => {
    const session = sessionOf(started({ 1: 0, 3: 0, 4: 0 }));
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ManagePanel session={session} send={() => {}} onLeave={() => {}} />
        </I18nProvider>,
      ),
    );
    expect(host.querySelector('[data-testid="basket"]')).toBeNull();
    act(() => requestHintAction({ kind: 'build', cell: 3 }));

    const basket = host.querySelector('[data-testid="basket"]');
    expect(basket).not.toBeNull();
    const picked = [...(basket?.querySelectorAll('button[data-cell][aria-pressed="true"]') ?? [])];
    expect(picked.map((b) => b.getAttribute('data-cell'))).toEqual(['3']);
    expect(host.querySelector('[data-testid="basket-total"]')?.textContent).toMatch(/^1 /);
  });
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

describe('trade draft card (UI redesign S4)', () => {
  it('says «Чесно» once the sides are within 67%, and warns that the trade completes a group', () => {
    const session = sessionOf(started({ 1: 0, 3: 0, 4: 2 }));
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <TradePanel session={session} send={() => {}} />
        </I18nProvider>,
      ),
    );
    act(() => requestHintAction({ kind: 'trade', target: 2, cell: 4, cash: 0, give: null }));
    const draft = host.querySelector('[data-testid="trade-draft"]');
    expect(draft?.querySelector('.trade-fair')).toBeNull();
    expect(draft?.querySelector('[data-testid="trade-unfair"]')).not.toBeNull();
    // Seat 0 (player 1) would hold all of group A.
    expect(draft?.textContent).toContain('Обмін дасть: 1 · повна група');

    const label = draft?.querySelector('[data-cell="4"]')?.textContent ?? '';
    const nominal = label.split('·')[1]?.replace(/\D/g, '') ?? '';
    type(draft?.querySelector<HTMLInputElement>('[data-testid="trade-give-cash"]'), nominal);
    expect(draft?.querySelector('[data-testid="trade-values"]')?.textContent).toContain('(100%)');
    expect(draft?.querySelector('.trade-fair')?.textContent).toBe('Чесно');
    expect(draft?.querySelector('[data-testid="trade-unfair"]')).toBeNull();
  });

  it('steps the money by 10 and names the stepper buttons', () => {
    const session = sessionOf(started({ 1: 0, 3: 0, 4: 2 }));
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <TradePanel session={session} send={() => {}} />
        </I18nProvider>,
      ),
    );
    act(() => requestHintAction({ kind: 'trade', target: 2, cell: 4, cash: 0, give: null }));
    const give = host.querySelector('[data-testid="trade-draft"] fieldset');
    const more = give?.querySelector<HTMLButtonElement>('button[aria-label="Більше грошей"]');
    act(() => more?.click());
    act(() => more?.click());
    expect(give?.querySelector<HTMLInputElement>('[data-testid="trade-give-cash"]')?.value).toBe(
      '20',
    );
  });
});
