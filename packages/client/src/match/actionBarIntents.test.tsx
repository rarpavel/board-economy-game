// @vitest-environment jsdom
/**
 * Tech-lead audit r1 M4: each button of the action bar sends its own action. «Купити» sending DECLINE_BUY passed every
 * unit test and only the nightly browser e2e caught it; here it fails in a second.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { ActionBar } from './ActionBar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const t = createTranslator('uk');

type Phase = 'preRoll' | 'awaitBuy' | 'postRoll';

/** Seat 1 on its own turn, standing on a free property it can afford. */
const session = (phase: Phase): RoomSession =>
  ({
    ...emptySession('m'),
    welcome: {
      seat: 1,
      config: {
        board: [{ kind: 'start' }, { kind: 'property', group: 'A', indexInGroup: 0 }],
        groups: { A: { price: 60, baseRent: 2, levelPrice: 50 } },
        infra: { price: 200, rentByCount: [25, 50, 100, 200] },
        levelRentMultipliers: [5, 15, 45],
      },
    },
    state: {
      seq: 5,
      status: 'playing',
      round: 2,
      turn: { seat: 1, phase, pendingExtraRoll: false, rollsThisTurn: 1, turnId: 3 },
      interrupts: [],
      cardChoice: null,
      seats: [{ seat: 1, cash: 1000, position: 1, jail: null }],
      cells: [{ owner: null }, { owner: null }],
    },
    // A deadline that waits on the player, so «Завершити хід» is a button (not the room's auto-end).
    timers: {
      type: 'timers',
      seq: 5,
      clockMs: 0,
      limitMs: 3_600_000,
      deadlines: [{ scope: 'turnStep', seat: 1, msLeft: 30_000 }],
    },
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

/** Renders the bar for `phase`, clicks the button whose text starts with `label`, returns what was sent. */
function press(phase: Phase, label: string): unknown[] {
  const sent: unknown[] = [];
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ActionBar session={session(phase)} send={(a) => sent.push(a)} />
      </I18nProvider>,
    ),
  );
  const button = [...host.querySelectorAll('button')].find((b) =>
    (b.textContent ?? '').trim().startsWith(label),
  );
  if (button === undefined) {
    const shown = [...host.querySelectorAll('button')].map((b) => b.textContent).join(' | ');
    throw new Error(`no button «${label}» in phase ${phase}; buttons: ${shown}`);
  }
  act(() => button.click());
  return sent;
}

/** The label up to its first placeholder, e.g. «Купити» of «Купити за {amount}». */
const lead = (key: Parameters<typeof t>[0]): string =>
  t(key, { amount: '\u0000' }).split('\u0000')[0]?.trim() ?? '';

it('«Купити» sends BUY', () => {
  expect(press('awaitBuy', lead('ui.turn.buy'))).toEqual([{ type: 'BUY' }]);
});

it('the auction button sends DECLINE_BUY', () => {
  expect(press('awaitBuy', lead('ui.turn.toAuction'))).toEqual([{ type: 'DECLINE_BUY' }]);
});

it('«Завершити хід» sends END_TURN', () => {
  expect(press('postRoll', lead('ui.turn.end'))).toEqual([{ type: 'END_TURN' }]);
});

it('«Кинути» sends ROLL', () => {
  expect(press('preRoll', lead('ui.turn.roll'))).toEqual([{ type: 'ROLL' }]);
});
