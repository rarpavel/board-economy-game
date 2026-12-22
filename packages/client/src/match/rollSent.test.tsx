// @vitest-environment jsdom
/**
 * Re-audit r5 u3 L5 (r3–r4 L1): after the tap «Кинути» waits for the board 1.5–4 s. It stays pressed down
 * (`data-sent`, match/turn.css) rather than greyed out, so it reads as «кидаю», not «вимкнено».
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { ActionBar } from './ActionBar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Seat 1 before its roll. */
const session = (): RoomSession =>
  ({
    ...emptySession('m'),
    welcome: { seat: 1, config: { board: [], groups: {}, infra: { price: 0 } } },
    state: {
      seq: 5,
      status: 'playing',
      round: 2,
      turn: { seat: 1, phase: 'preRoll', pendingExtraRoll: false, rollsThisTurn: 0, turnId: 3 },
      interrupts: [],
      cardChoice: null,
      seats: [{ seat: 1, cash: 1000, position: 3, jail: null }],
      cells: [],
    },
    timers: { type: 'timers', seq: 5, clockMs: 0, limitMs: 3_600_000, deadlines: [] },
  }) as unknown as RoomSession;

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

const roll = (): HTMLButtonElement | null => host.querySelector('button.turn-go');

it('is pressed down, not just disabled, once tapped and while the board plays the roll', () => {
  const sent: unknown[] = [];
  const render = (held: boolean): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ActionBar session={session()} send={(a) => sent.push(a)} held={held} />
        </I18nProvider>,
      ),
    );
  render(false);
  expect(roll()?.hasAttribute('data-sent')).toBe(false);
  expect(roll()?.getAttribute('aria-disabled')).toBe('false');
  act(() => roll()?.click());
  expect(sent).toEqual([{ type: 'ROLL' }]);
  expect(roll()?.getAttribute('data-sent')).toBe('true');
  expect(roll()?.getAttribute('aria-disabled')).toBe('true');
  // The room answered; the board still plays the roll on the held picture.
  render(true);
  expect(roll()?.getAttribute('data-sent')).toBe('true');
});
