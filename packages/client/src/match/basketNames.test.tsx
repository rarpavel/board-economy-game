// @vitest-environment jsdom
/**
 * Clarity audit r2 H4: on a 360×640 phone the build basket's sticky foot covers the rows, so «1 рівень · 43» said
 * nothing about where the level goes. The foot names the picked properties, in the order they were picked.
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
describe('build basket foot (clarity audit r2 H4)', () => {
  it('names the properties the levels go on, and nothing while the basket is empty', () => {
    const session = sessionOf(started({ 1: 0, 3: 0, 4: 0 }));
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ManagePanel session={session} send={() => {}} onLeave={() => {}} />
        </I18nProvider>,
      ),
    );
    act(() => requestHintAction({ kind: 'build', cell: 3 }));
    const names = (): string | null | undefined =>
      host.querySelector('[data-testid="basket-names"]')?.textContent;
    const nameOf = (cell: number): string =>
      host.querySelector(`#build-name-${cell}`)?.textContent ?? '';
    expect(nameOf(3)).not.toBe('');
    expect(names()).toBe(nameOf(3));

    const add1 = host.querySelector<HTMLButtonElement>('button[data-cell="1"]');
    act(() => add1?.click());
    expect(names()).toBe(`${nameOf(3)} і ${nameOf(1)}`);

    const remove3 = host.querySelector<HTMLButtonElement>('button[data-cell="3"]');
    const remove1 = host.querySelector<HTMLButtonElement>('button[data-cell="1"]');
    act(() => remove3?.click());
    act(() => remove1?.click());
    expect(host.querySelector('[data-testid="basket-names"]')).toBeNull();
  });
});
