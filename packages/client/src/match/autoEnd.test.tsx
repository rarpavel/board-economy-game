// @vitest-environment jsdom
/**
 * Round 2 fix H16 (UI game feel H1, island motion M5): the 2 s auto-end after the roll (D114) is no warning: no ring,
 * no «warn» sound, and «Залишилось 5 секунд» is not said. D266: the room ends that turn by itself, so «Завершити хід»
 * is not shown at all; it stays for a turn that waits on the player (something to build or redeem).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audio } from '../audio/engine.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { emptySession, type RoomSession } from '../net/session.ts';
import type { Say } from '../plan/announce.ts';
import { useTimerSay } from '../plan/useTimerSay.ts';
import { ActionBar } from './ActionBar.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const t = createTranslator('uk');

type Deadline = { scope: string; seat: number | null; msLeft: number; auto?: true };

/** Seat 1 after its roll with nothing left to do: the bar offers «Завершити хід». */
const session = (deadlines: Deadline[], timersSeq = 5): RoomSession =>
  ({
    ...emptySession('m'),
    welcome: { seat: 1, config: { board: [], groups: {}, infra: { price: 0 } } },
    state: {
      seq: 5,
      status: 'playing',
      round: 2,
      turn: { seat: 1, phase: 'postRoll', pendingExtraRoll: false, rollsThisTurn: 1 },
      interrupts: [],
      cardChoice: null,
      seats: [{ seat: 1, cash: 1000, position: 3, jail: null }],
      cells: [],
    },
    timers: { type: 'timers', seq: timersSeq, clockMs: 0, limitMs: 3_600_000, deadlines },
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
  vi.restoreAllMocks();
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

describe('the auto-end after the roll (round 2 fix H16)', () => {
  it('shows no «Завершити хід», no warning ring and plays no warning', () => {
    const play = vi.spyOn(audio(), 'play');
    bar(session([{ scope: 'turnStep', seat: 1, msLeft: 4_000, auto: true }]));
    expect(host.querySelector('button')).toBeNull();
    expect(host.querySelector('[data-testid="timer"]')).toBeNull();
    // Re-audit r4 u3 H1: a quiet line with a fill to the deadline says the turn is ending.
    const line = host.querySelector('[data-testid="auto-end"]');
    expect(line?.textContent).toBe(t('ui.turn.autoEnd'));
    expect(line?.querySelector('.auto-end-fill')).not.toBeNull();
    act(() => void vi.advanceTimersByTime(4_000));
    expect(play).not.toHaveBeenCalledWith('sfx.timer.warn');
  });

  it('shows the line only once the board has played the turn', () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ActionBar
            session={session([{ scope: 'turnStep', seat: 1, msLeft: 4_000, auto: true }])}
            send={() => undefined}
            held
          />
        </I18nProvider>,
      ),
    );
    expect(host.querySelector('[data-testid="auto-end"]')).toBeNull();
  });

  it('keeps «Завершити хід» and the ring for a step that is the player’s own decision', () => {
    bar(session([{ scope: 'turnStep', seat: 1, msLeft: 30_000 }]));
    expect(host.querySelector('button')?.textContent).toBe(t('ui.turn.end'));
    expect(host.querySelector('[data-testid="timer"]')).not.toBeNull();
    expect(host.querySelector('[data-testid="auto-end"]')).toBeNull();
  });

  it('does not flash «Завершити хід» before the timers of the new state arrive', () => {
    bar(session([{ scope: 'awaitBuy', seat: 1, msLeft: 30_000 }], 4));
    expect(host.querySelector('button')).toBeNull();
  });

  it('keeps it hidden while the board still plays a turn the room ended by itself', () => {
    bar(session([{ scope: 'turnStep', seat: 1, msLeft: 2_000, auto: true }]));
    // The room ended the turn; the held picture is still the same state, the timers are already newer.
    bar(session([], 6));
    expect(host.querySelector('button')).toBeNull();
    // Re-audit r4 u2 M1: the line stays, so the action zone does not empty and the card slot does not jump.
    expect(host.querySelector('[data-testid="auto-end"]')).not.toBeNull();
  });

  it('says no «Залишилось N секунд»', () => {
    const push = vi.fn<(say: Say | null) => void>();
    function Probe({ s }: { s: RoomSession }) {
      useTimerSay(s, t, push);
      return null;
    }
    act(() =>
      root.render(
        <Probe s={session([{ scope: 'turnStep', seat: 1, msLeft: 12_000, auto: true }])} />,
      ),
    );
    act(() => void vi.advanceTimersByTime(12_500));
    expect(push.mock.calls.filter(([say]) => say !== null)).toEqual([]);
  });
});

describe('the auto-end after a build at «Завершити хід» (re-audit r5 u2 L1)', () => {
  const at = (s: RoomSession, turnId: number, held: boolean): void =>
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <ActionBar
            session={
              { ...s, state: { ...s.state, turn: { ...s.state?.turn, turnId } } } as RoomSession
            }
            send={() => undefined}
            held={held}
          />
        </I18nProvider>,
      ),
    );

  it('shows the line at once while the board grows the levels', () => {
    at(session([{ scope: 'turnStep', seat: 1, msLeft: 30_000 }]), 7, false);
    expect(host.querySelector('button')?.textContent).toBe(t('ui.turn.end'));
    // Built: the room will end the turn by itself, the board is still playing the build.
    at(session([{ scope: 'turnStep', seat: 1, msLeft: 2_000, auto: true }], 6), 7, true);
    expect(host.querySelector('button')).toBeNull();
    expect(host.querySelector('[data-testid="auto-end"]')).not.toBeNull();
  });

  it('still waits for the board in a new turn', () => {
    at(session([{ scope: 'turnStep', seat: 1, msLeft: 30_000 }]), 7, false);
    at(session([{ scope: 'turnStep', seat: 1, msLeft: 2_000, auto: true }], 6), 8, true);
    expect(host.querySelector('[data-testid="auto-end"]')).toBeNull();
  });

  it('shows no «Завершити хід» on a held picture the player has not seen at rest (island r4 L1)', () => {
    at(session([{ scope: 'turnStep', seat: 1, msLeft: 30_000 }]), 9, true);
    expect(host.querySelector('button')).toBeNull();
    at(session([{ scope: 'turnStep', seat: 1, msLeft: 30_000 }]), 9, false);
    expect(host.querySelector('button')?.textContent).toBe(t('ui.turn.end'));
    // Held again in the same turn (a build that leaves more to do): the button stays.
    at(session([{ scope: 'turnStep', seat: 1, msLeft: 30_000 }]), 9, true);
    expect(host.querySelector('button')?.textContent).toBe(t('ui.turn.end'));
  });
});
