// @vitest-environment jsdom
/**
 * Scenario audit r3 group 7 M-4 (UX v2 §7.3, as the auction's З40 and the choice card): after the roll the player's own
 * buy card takes free focus to its name, never to «Купити»; «Завершити хід» takes free focus once per turn. Focus held
 * elsewhere stays.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import { ActionBar } from './ActionBar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Phase = 'awaitBuy' | 'postRoll';

/** Seat 1 on its own turn, standing on a free property it can afford. */
const session = (phase: Phase, turnId = 3): RoomSession =>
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
      turn: { seat: 1, phase, pendingExtraRoll: false, rollsThisTurn: 1, turnId },
      interrupts: [],
      cardChoice: null,
      seats: [{ seat: 1, cash: 1000, position: 1, jail: null }],
      cells: [{ owner: null }, { owner: null }],
    },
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
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    f(0);
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

function show(s: RoomSession): void {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <ActionBar session={s} send={() => {}} />
      </I18nProvider>,
    ),
  );
}

const endButton = (): HTMLButtonElement | undefined =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Завершити хід');

describe('own buy card and «Завершити хід» take free focus (scenario r3 g7 M-4)', () => {
  it('the buy card takes free focus to its name, not to a button', () => {
    show(session('awaitBuy'));
    const at = document.activeElement;
    expect(at?.closest('[data-testid="buy-card"] h3')).not.toBeNull();
    expect(at?.tagName).not.toBe('BUTTON');
  });

  it('«Завершити хід» takes free focus once per turn', () => {
    show(session('postRoll'));
    expect(document.activeElement).toBe(endButton());
    act(() => (document.activeElement as HTMLElement).blur());
    const next = session('postRoll');
    show({ ...next, state: { ...(next.state as object), seq: 6 } } as RoomSession);
    expect(document.activeElement).toBe(document.body);
    show(session('postRoll', 4));
    expect(document.activeElement).toBe(endButton());
  });

  it('focus in a field elsewhere stays', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    show(session('awaitBuy'));
    expect(document.activeElement).toBe(input);
    show(session('postRoll'));
    expect(document.activeElement).toBe(input);
    input.remove();
  });
});
