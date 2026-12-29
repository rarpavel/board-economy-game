// @vitest-environment jsdom
/** Spec §25 З751: the board of a replay is painted in the colours of the match, not only the names beside it. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { SeatColoursProvider, seatColours } from '../match/seatColours.ts';
import type { PastMatch } from '../net/pastMatch.ts';
import { ReplayScreen } from './ReplayScreen.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const setColours = vi.hoisted(() => vi.fn());
vi.mock('../board/BoardCanvas.tsx', () => ({ BoardCanvas: () => null }));
/** A board that takes everything and draws nothing (WebGL). */
vi.mock('../board/boardEvents.ts', async (original) => {
  const real = await original<typeof import('../board/boardEvents.ts')>();
  const view = new Proxy({}, { get: (_, k) => (k === 'setColours' ? setColours : () => false) });
  return {
    ...real,
    useBoardEvents: (o: Parameters<typeof real.useBoardEvents>[0]) => ({
      ...real.useBoardEvents(o),
      view,
    }),
  };
});
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  },
);

const config = createRulesetConfig(40, 3);
const begun = reduce(
  null as unknown as MatchState,
  {
    type: 'SYS_START',
    by: 'system',
    seq: 1,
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
  } as Action,
);
if (!begun.ok) throw new Error(begun.error);
const state = project(begun.state, { kind: 'seat', seat: 0 }) as unknown as State;
const match: PastMatch = {
  skin: 'skin.island',
  replay: 'ready',
  seats: [
    { seat: 1, place: 1, who: 'player', nick: 'Марко' },
    { seat: 0, place: 2, who: 'you', nick: null },
    { seat: 2, place: 3, who: 'bot', nick: null },
  ],
  story: null,
};

it('paints every player of the board', () => {
  const root = createRoot(document.createElement('div'));
  const colours = seatColours(3, [
    { seat: 0, slot: 2 },
    { seat: 1, slot: 0 },
  ]);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <SeatColoursProvider value={colours}>
          <ReplayScreen
            match={match}
            replay={{
              seat: 0,
              config: config as unknown as Config,
              frames: [{ batches: [], state }],
            }}
            onClose={() => undefined}
          />
        </SeatColoursProvider>
      </I18nProvider>,
    ),
  );
  const sent = setColours.mock.lastCall?.[0] as ReadonlyMap<number, number>;
  // Board players are seats + 1.
  expect(Object.fromEntries(sent)).toEqual({ 1: 3, 2: 1, 3: 2 });
  act(() => root.unmount());
});
