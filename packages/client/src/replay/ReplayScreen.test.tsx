// @vitest-environment jsdom
/** Spec §25 З790: a past match by turns, without the board itself (WebGL): what stands around it, and how it closes. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState } from '@rollisle/engine';
import type { Config, State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { Replay } from '../net/matchReplay.ts';
import type { PastMatch } from '../net/pastMatch.ts';
import { closeOnBack } from '../ui/overlay/backCloses.ts';
import { ReplayScreen } from './ReplayScreen.tsx';

vi.mock('../board/BoardCanvas.tsx', () => ({ BoardCanvas: () => null }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
const start = project(begun.state, { kind: 'seat', seat: 0 }) as unknown as State;

const replay: Replay = {
  seat: 0,
  config: config as unknown as Config,
  frames: [
    { batches: [], state: start },
    {
      batches: [{ seq: 2, events: [{ type: 'SURRENDERED', payload: { seat: 1 } }] }],
      // A lasting event stands over the plaza: its badge is asked for in the very render.
      state: {
        ...start,
        globalEvent: {
          cardId: 'G5',
          mod: { kind: 'propertyRentMult', multBp: 5000 },
          drawnBy: 1,
          expiresAtEndOfRound: 2,
        },
        seats: start.seats.map((s) =>
          s.seat === 1 ? { ...s, status: 'surrendered' } : { ...s, cash: 300 },
        ),
      } as State,
    },
    { batches: [], state: start },
  ],
};
const match: PastMatch = {
  skin: 'skin.island',
  replay: 'ready',
  seats: [
    { seat: 0, place: 1, who: 'you', nick: null },
    { seat: 1, place: 3, who: 'player', nick: 'Марко' },
    { seat: 2, place: 2, who: 'bot', nick: null },
  ],
  story: null,
};

let root: Root;
const onClose = vi.fn();
beforeEach(() => {
  onClose.mockReset();
  root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ReplayScreen match={match} replay={replay} onClose={onClose} />
      </I18nProvider>,
    ),
  );
});
afterEach(() => act(() => root.unmount()));

const at = (id: string): HTMLElement =>
  document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`) as HTMLElement;
const slide = (value: string): void => {
  const input = document.body.querySelector<HTMLInputElement>('.replay input[type="range"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
  act(() => void input?.dispatchEvent(new Event('input', { bubbles: true })));
};

it('jumps to a turn, back and to the end, and names them', () => {
  expect(at('replay-at').textContent).toBe('Початок партії');
  slide('1');
  expect(at('replay-at').textContent).toBe('Хід 1 з 1');
  expect(document.body.querySelector('.replay-log')?.textContent).toContain('Марко');
  expect(document.body.querySelector('[data-seat="1"]')?.textContent).toContain('поза грою');
  act(() => at('replay-prev').click());
  expect(at('replay-at').textContent).toBe('Початок партії');
  expect(document.body.querySelector('[data-seat="1"]')?.textContent).not.toContain('поза грою');
  slide('2');
  expect(at('replay-at').textContent).toBe('Кінець партії');
  expect(at('replay-next').getAttribute('aria-disabled')).toBe('true');
});

it('a jump brings the money of its turn at once, not as a loss', () => {
  slide('1');
  const mine = document.body.querySelector('.replay-players [data-seat="0"]');
  expect(mine?.querySelector('[data-testid="cash"]')?.textContent).toBe('300');
  expect(mine?.textContent).not.toContain('−');
});

it('offers nothing to do in the match', () => {
  const words = [...document.body.querySelectorAll('.replay button')].map((b) => b.textContent);
  for (const w of ['Кинути', 'Купити', 'Здатися', 'Обмін']) expect(words).not.toContain(w);
});

it('the system «back» closes the replay alone, then it is the hub’s again', () => {
  expect((history.state as { rlHubScreen?: boolean }).rlHubScreen).toBe(true);
  expect(closeOnBack()).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
  act(() => root.unmount());
  expect(closeOnBack()).toBe(false);
  root = createRoot(document.createElement('div'));
});
