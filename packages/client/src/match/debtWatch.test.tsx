// @vitest-environment jsdom
/**
 * Scenario audit r3 group 2 H-1 (spec §25 З184, D448): while another seat raises money for a debt, the others read who
 * owes whom and how much, with the time left, instead of a bare «Хід: …».
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { ActionBar } from './ActionBar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Creditor = { kind: 'bank' } | { kind: 'player'; seat: number };
const session = (me: number | null, creditor: Creditor | null, turnSeat = 0): RoomSession =>
  ({
    ...emptySession('m'),
    welcome: {
      seat: me,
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
      lastRound: false,
      turn: {
        seat: turnSeat,
        phase: 'postRoll',
        pendingExtraRoll: false,
        rollsThisTurn: 1,
        turnId: 3,
      },
      interrupts:
        creditor === null
          ? []
          : [{ kind: 'debt', debtor: 0, creditor, amount: 870, cause: 'rent', resume: {} }],
      cardChoice: null,
      seats: [
        { seat: 0, cash: 76, position: 1, jail: null, status: 'active' },
        { seat: 1, cash: 900, position: 0, jail: null, status: 'active' },
        { seat: 2, cash: 500, position: 0, jail: null, status: 'active' },
      ],
      cells: [{ owner: null }, { owner: 1 }],
    },
    timers: {
      type: 'timers',
      seq: 5,
      clockMs: 0,
      limitMs: 3_600_000,
      deadlines: [{ scope: 'debt', seat: 0, msLeft: 48_000 }],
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

const render = (s: RoomSession): HTMLElement | null => {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ActionBar session={s} send={() => undefined} />
      </I18nProvider>,
    ),
  );
  return host.querySelector<HTMLElement>('[data-testid="debt-watch"]');
};

describe('someone else’s debt (D448)', () => {
  it('the creditor reads that the money is for them, with a countdown', () => {
    const line = render(session(1, { kind: 'player', seat: 1 }));
    expect(line?.textContent).toContain('збирає 870 → тобі');
    expect(line?.textContent).toContain('Гра чекає, доки борг сплатять або оголосять банкрутство');
    expect(line?.querySelector('[role="timer"], .timer-ring, svg')).not.toBeNull();
  });
  it('a third player reads the creditor’s name; a bank debt says «банку»', () => {
    expect(render(session(2, { kind: 'player', seat: 1 }))?.textContent).not.toContain('тобі');
    expect(render(session(2, { kind: 'bank' }))?.textContent).toContain('870 → банку');
  });
  it('a spectator sees it, and so does the turn seat while another seat pays a card (globalPay)', () => {
    expect(render(session(null, { kind: 'bank' }))?.textContent).toContain('870 → банку');
    expect(render(session(1, { kind: 'player', seat: 1 }, 1))?.textContent).toContain('→ тобі');
  });
  it('the debtor has no such line, and without a debt the turn line stays', () => {
    expect(render(session(0, { kind: 'bank' }))).toBeNull();
    expect(render(session(2, null))).toBeNull();
    expect(host.textContent).toContain('Хід:');
  });
});
