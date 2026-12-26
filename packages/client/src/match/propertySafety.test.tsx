// @vitest-environment jsdom
/**
 * Re-audit r3 line E: «Продати рівень» asks once more outside one's own debt (u4 M4), the build basket says what a
 * level costs and what the rent becomes and takes a level back with «−» (u4 M8), the cell card keeps price and rent in
 * one line where the rents table does not fit (u4 M9). The state is a real engine state projected for seat 0.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, SeatId } from '@rollisle/engine';
import type { ClientIntent } from '@rollisle/protocol';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { CellCard } from './CellCard.tsx';
import { onCellAction, type CellAction } from './cellAction.ts';
import { requestHintAction } from './hintAction.ts';
import { ManagePanel } from './ManagePanel.tsx';
import { ARM_MS } from './useArmed.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function apply(s: MatchState | null, a: Omit<Action, 'seq'>): MatchState {
  const r = reduce(s as MatchState, { ...a, seq: (s?.seq ?? 0) + 1 } as Action);
  if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
  return r.state;
}

type Own = Readonly<Record<number, { owner: SeatId; level?: 0 | 1 | 2 | 3 }>>;

/** A 3-seat match after the role pick, seat 0 to move, with the cells of `own` set. */
function started(own: Own, debt: number | null = null): MatchState {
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
  s = apply(s, {
    type: 'SYS_ROLE_OFFERS',
    by: 'system',
    offers: {
      0: ['logist', 'auctioneer'],
      1: ['traveler', 'auctioneer'],
      2: ['financier', 'auctioneer'],
    },
  } as Omit<Action, 'seq'>);
  s = apply(s, {
    type: 'SYS_ROLE_RESOLVE',
    by: 'system',
    randomPicks: { 0: 'logist', 1: 'traveler', 2: 'financier' },
    freeOrder: ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'],
  } as Omit<Action, 'seq'>);
  return {
    ...s,
    interrupts:
      debt === null
        ? s.interrupts
        : ([
            ...s.interrupts,
            { kind: 'debt', debtor: 0, amount: debt, creditor: { kind: 'bank' } },
          ] as unknown as MatchState['interrupts']),
    cells: s.cells.map((c) => {
      const o = own[c.index];
      return o === undefined ? c : { ...c, owner: o.owner, level: o.level ?? 0 };
    }),
  };
}

function sessionOf(s: MatchState): RoomSession {
  return {
    ...emptySession('m'),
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
  vi.useRealTimers();
});

const panel = (s: MatchState, sent: ClientIntent[]): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ManagePanel
          session={sessionOf(s)}
          send={(a) => sent.push(a)}
          onLeave={() => {}}
          listAlways
        />
      </I18nProvider>,
    ),
  );
const sellButton = (): HTMLButtonElement | null =>
  host.querySelector<HTMLButtonElement>('[data-testid="sell-level"]');

// Group A = cells 1, 3, 4 (engine config, spec §2).
const groupA: Own = { 1: { owner: 0, level: 1 }, 3: { owner: 0 }, 4: { owner: 0 } };

describe('«Продати рівень» asks once more (re-audit r3 u4 M4)', () => {
  it('the first tap arms it with the rent it leaves, the second sells', () => {
    const sent: ClientIntent[] = [];
    panel(started(groupA), sent);
    const before = sellButton()?.textContent;
    expect(before).toMatch(/^Продати рівень · \+\d+$/);
    act(() => sellButton()?.click());
    expect(sent).toEqual([]);
    expect(sellButton()?.textContent).toMatch(/^Так, продати · \+\d+$/);
    expect(sellButton()?.hasAttribute('data-armed')).toBe(true);
    const rent = host.querySelector('.sell-rent');
    expect(rent?.textContent).toMatch(/^Рента \d+ → \d+$/);
    expect(sellButton()?.getAttribute('aria-describedby')).toBe(rent?.id);
    act(() => sellButton()?.click());
    expect(sent).toEqual([{ type: 'SELL_UPGRADE', cell: 1 }]);
  });

  it('disarms by itself after a few seconds', () => {
    vi.useFakeTimers();
    const sent: ClientIntent[] = [];
    panel(started(groupA), sent);
    act(() => sellButton()?.click());
    act(() => vi.advanceTimersByTime(ARM_MS + 10));
    expect(sellButton()?.textContent).toMatch(/^Продати рівень/);
    act(() => sellButton()?.click());
    expect(sent).toEqual([]);
  });

  it('in one’s own debt one tap sells, as before', () => {
    const sent: ClientIntent[] = [];
    panel(started(groupA, 5000), sent);
    act(() => sellButton()?.click());
    expect(sent).toEqual([{ type: 'SELL_UPGRADE', cell: 1 }]);
  });

  it('the cell card asks the same way before it hands the sale to the panel', () => {
    const s = started(groupA);
    const state = project(s, { kind: 'seat', seat: 0 }) as unknown as State;
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <CellCard
            state={state}
            config={s.config as unknown as Config}
            cell={1}
            skin={null}
            you={0}
            atTop={false}
          />
        </I18nProvider>,
      ),
    );
    const asked: CellAction[] = [];
    const off = onCellAction((a) => asked.push(a));
    act(() => sellButton()?.click());
    expect(asked).toEqual([]);
    expect(sellButton()?.textContent).toMatch(/^Так, продати/);
    act(() => sellButton()?.click());
    off();
    expect(asked).toEqual([{ kind: 'sell', cell: 1 }]);
  });
});

describe('the build basket says what a level costs and gives (re-audit r3 u4 M8)', () => {
  it('each free row names its price and the rent before and after; a picked level comes out with «−»', () => {
    const sent: ClientIntent[] = [];
    panel(started({ 1: { owner: 0 }, 3: { owner: 0 }, 4: { owner: 0 } }), sent);
    act(() => requestHintAction({ kind: 'build', cell: 3 }));
    const rows = [...host.querySelectorAll('[data-testid="basket-after"]')].map(
      (r) => r.textContent ?? '',
    );
    expect(rows).toHaveLength(3);
    for (const r of rows) {
      const m = /^Рівень коштує (\d+) · рента (\d+) → (\d+)$/.exec(r);
      expect(m).not.toBeNull();
      expect(Number(m?.[3])).toBeGreaterThan(Number(m?.[2]));
    }
    const step = host.querySelector<HTMLButtonElement>('button[data-cell="3"]');
    expect(step?.textContent).toBe('−');
    expect(step?.closest('li')?.querySelector('.pip-new')).not.toBeNull();
    expect(host.querySelector('.basket-foot [data-testid="basket-total"]')).not.toBeNull();
    act(() => step?.click());
    expect(step?.textContent).toBe('+');
    expect(step?.getAttribute('aria-pressed')).toBe('false');
    expect(host.querySelector('[data-testid="basket-total"]')?.textContent).toMatch(/^0 /);
  });
});

describe('the cell card keeps price and rent in one line (re-audit r3 u4 M9)', () => {
  const card = (s: MatchState, cell: number): string => {
    const state = project(s, { kind: 'seat', seat: 0 }) as unknown as State;
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <CellCard
            state={state}
            config={s.config as unknown as Config}
            cell={cell}
            skin={null}
            you={0}
            atTop={false}
          />
        </I18nProvider>,
      ),
    );
    return host.querySelector('[data-testid="cell-sum"]')?.textContent ?? '';
  };

  it('a free cell: its price and base rent', () => {
    const s = started({});
    const g = s.config.groups.A;
    expect(card(s, 1)).toBe(`Ціна ${g.price} · рента ${g.baseRent}`);
  });

  it('an owned cell: no extra line, its line above names the rent now', () => {
    const s = started({ 1: { owner: 1 }, 3: { owner: 1 }, 4: { owner: 1 } });
    expect(card(s, 1)).toBe('');
    expect(host.querySelector('.cell-meta')?.textContent).toMatch(/рента \d+/);
  });
});
