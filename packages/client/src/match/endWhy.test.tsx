// @vitest-environment jsdom
/**
 * Re-audit r5 u2 L3, L7: «Завершити хід» says why the turn waits (a level to build or a mortgage to redeem, the room's
 * own D114 check), and the bar's ring names what it counts.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { ActionBar } from './ActionBar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Deadline = { scope: string; seat: number | null; msLeft: number; auto?: true };

/** Seat 1 after its roll, the room waiting for «Завершити хід»; `cells` decide what is left to do. */
const session = (cells: unknown[], deadlines: Deadline[]): RoomSession =>
  ({
    ...emptySession('m'),
    welcome: { seat: 1, config: { board: [], groups: {}, infra: { price: 0 }, redeemFeeBp: 1000 } },
    state: {
      seq: 5,
      status: 'playing',
      round: 2,
      turn: { turnId: 7, seat: 1, phase: 'postRoll', pendingExtraRoll: false, rollsThisTurn: 1 },
      interrupts: [],
      cardChoice: null,
      seats: [{ seat: 1, cash: 100, position: 3, jail: null }],
      cells,
    },
    timers: { type: 'timers', seq: 5, clockMs: 0, limitMs: 3_600_000, deadlines },
  }) as unknown as RoomSession;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const bar = (s: RoomSession): void =>
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ActionBar session={s} send={() => undefined} />
      </I18nProvider>,
    ),
  );
const turn: Deadline[] = [{ scope: 'turnStep', seat: 1, msLeft: 30_000 }];

it('says a mortgage can be redeemed when that is what the turn waits for', () => {
  bar(session([{ owner: 1, mortgage: { principal: 30, feePaid: false } }], turn));
  expect(host.querySelector('button')?.textContent).toBe('Завершити хід');
  const why = host.querySelector('[data-testid="end-why"]');
  expect(why?.textContent).toBe('Можна викупити заставу');
  expect(host.querySelector('button')?.getAttribute('aria-describedby')).toBe(why?.id);
});

it('says nothing more when the redemption is out of reach', () => {
  bar(session([{ owner: 1, mortgage: { principal: 300, feePaid: false } }], turn));
  expect(host.querySelector('button')?.textContent).toBe('Завершити хід');
  expect(host.querySelector('[data-testid="end-why"]')).toBeNull();
});

it('names what the ring counts', () => {
  bar(session([], turn));
  expect(host.querySelector('[data-testid="timer"] .timer-label')?.textContent).toBe('Хід');
  bar(session([], [{ scope: 'awaitBuy', seat: 1, msLeft: 30_000 }]));
  expect(host.querySelector('[data-testid="timer"] .timer-label')?.textContent).toBe('Купівля');
});
