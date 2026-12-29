// @vitest-environment jsdom
/** Spec §25 З930: the screen of a friend who watches, without the board itself (WebGL) and with a room played by the test. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState } from '@rollisle/engine';
import type { ServerMessage } from '@rollisle/protocol';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import type { OpenWatch, WatchHandlers } from '../net/watch.ts';
import { closeOnBack } from '../ui/overlay/backCloses.ts';
import { RETRY_MS, WatchScreen } from './WatchScreen.tsx';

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
const start = project(begun.state, { kind: 'spectator' }) as unknown as State;

const welcome = {
  type: 'welcome',
  matchId: 'm1',
  seat: null,
  config,
} as unknown as ServerMessage;
const state = (over: Partial<State> = {}): ServerMessage =>
  ({ type: 'state', state: { ...start, ...over } }) as unknown as ServerMessage;
const seats: ServerMessage = {
  type: 'watchSeats',
  seats: [
    { seat: 0, slot: 2, nick: 'Леся' },
    { seat: 1, slot: 0, nick: null },
  ],
};

let root: Root;
let host: HTMLDivElement;
let rooms: { h: WatchHandlers; leave: ReturnType<typeof vi.fn> }[];
let onClose: ReturnType<typeof vi.fn<() => void>>;
let answer: OpenWatch;

beforeEach(() => {
  vi.useFakeTimers();
  rooms = [];
  onClose = vi.fn<() => void>();
  answer = (_id, h) => {
    const leave = vi.fn();
    rooms.push({ h, leave });
    return Promise.resolve({ leave });
  };
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
async function open(): Promise<void> {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <WatchScreen
          matchId="m1"
          onClose={onClose}
          connect={(...a) => answer(...a)}
          token={() => Promise.resolve('t')}
        />
      </I18nProvider>,
    ),
  );
  await settle();
}
const say = (...msgs: ServerMessage[]): void =>
  act(() => msgs.forEach((m) => rooms.at(-1)?.h.onMessage(m)));
const at = (id: string): Element | null => document.querySelector(`[data-testid="${id}"]`);
const line = (): string => at('watch-line')?.textContent ?? '';

it('shows the table: the friend by nick, the others by number, and nothing to act with', async () => {
  await open();
  say(welcome, state(), seats);
  const names = [...document.querySelectorAll('.replay-players .nick')].map((e) => e.textContent);
  expect(names.slice(0, 2)).toEqual(['Леся', 'Гравець 1']);
  expect(line()).toBe('');
  const buttons = [...document.querySelectorAll('.replay-side button')];
  expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(['Закрити']);
});

it('writes the journal from the history of the room', async () => {
  await open();
  const history = {
    type: 'history',
    batches: [{ seq: 2, events: [{ type: 'SURRENDERED', payload: { seat: 0 } }] }],
  } as unknown as ServerMessage;
  say(welcome, state(), seats, history);
  expect(at('journal')?.textContent).toContain('Леся');
});

it('says one and the same thing whatever the reason of a refusal, and does not try again', async () => {
  const tried = vi.fn();
  answer = () => {
    tried();
    return Promise.reject(Object.assign(new Error('watch unavailable'), { code: 403 }));
  };
  await open();
  await settle(60_000);
  expect(tried).toHaveBeenCalledTimes(1);
  expect(line()).toBe('Зараз цю партію подивитися не вийде');
  expect(at('watch-retry')).toBeNull();
});

it('comes back by itself after a lost connection and keeps the board meanwhile', async () => {
  await open();
  say(welcome, state(), seats);
  act(() => rooms[0]?.h.onEnd('network'));
  expect(line()).toContain('Відновлюємо');
  expect(document.querySelector('.replay-players')).not.toBeNull();
  await settle(RETRY_MS[0]);
  expect(rooms).toHaveLength(2);
  say(welcome, state(), seats);
  expect(line()).toBe('');
});

it('stops trying after the last wait and offers one more try', async () => {
  answer = () => Promise.reject(new Error('offline'));
  await open();
  for (const ms of RETRY_MS) await settle(ms);
  expect(line()).toContain('Партія не відкрилася');
  answer = (_id, h) => {
    rooms.push({ h, leave: vi.fn() });
    return Promise.resolve({ leave: vi.fn() });
  };
  act(() => (at('watch-retry') as HTMLButtonElement).click());
  await settle();
  say(welcome, state(), seats);
  expect(at('watch-line')).toBeNull();
});

it.each([
  ['ended', 'Перегляд закінчився'],
  ['replaced', 'Ти дивишся цю партію в іншому вікні'],
] as const)('%s: says so and does not come back', async (end, words) => {
  await open();
  say(welcome, state(), seats);
  act(() => rooms[0]?.h.onEnd(end));
  await settle(60_000);
  expect(rooms).toHaveLength(1);
  expect(line()).toBe(words);
});

it('names the first place at the end, also once the room has closed the watching', async () => {
  await open();
  const over = state({
    status: 'finished',
    result: { ranking: [0, 1, 2] },
  } as unknown as Partial<State>);
  say(welcome, over, seats);
  act(() => rooms[0]?.h.onEnd('ended'));
  expect(line()).toBe('Партію зіграно. Перше місце: Леся');
});

it('leaves the room with the screen, also when the join lands after it closed', async () => {
  await open();
  act(() => root.render(null));
  expect(rooms[0]?.leave).toHaveBeenCalledTimes(1);

  let land = (): void => undefined;
  const leave = vi.fn();
  answer = () => new Promise((r) => (land = () => r({ leave })));
  await open();
  act(() => root.render(null));
  land();
  await settle();
  expect(leave).toHaveBeenCalledTimes(1);
});

it('«back» closes it', async () => {
  await open();
  act(() => expect(closeOnBack()).toBe(true));
  expect(onClose).toHaveBeenCalled();
});
