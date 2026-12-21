// @vitest-environment jsdom
/** UI redesign G2: «Твій хід» and «думає…» follow the turn as the board plays it. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../board/model.ts';
import type { GameEvent } from '../events/eventQueue.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { audio } from '../audio/engine.ts';
import { PlayerPanel } from './PlayerPanel.tsx';
import { TurnBanner } from './TurnBanner.tsx';
import { NO_TURN_CUE, nextTurnCue, thinks, TURN_BANNER_MS, TURN_HAPTIC_MS } from './turnCue.ts';
import type { SeatPresence } from './presence.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const turn = (seat: number): GameEvent =>
  ({ type: 'TURN_STARTED', payload: { seat } }) as unknown as GameEvent;
const ended = { type: 'MATCH_ENDED', payload: {} } as unknown as GameEvent;
const moved = { type: 'MOVED', payload: { seat: 1 } } as unknown as GameEvent;

describe('turn cue', () => {
  it('counts own turns, keeps the other seat while its turn plays, clears it at the end', () => {
    let cue = nextTurnCue(NO_TURN_CUE, turn(1), 0);
    expect(cue).toEqual({ own: 0, other: 1 });
    expect(nextTurnCue(cue, moved, 0)).toBe(cue);
    expect(nextTurnCue(cue, turn(1), 0)).toBe(cue);
    cue = nextTurnCue(cue, turn(0), 0);
    expect(cue).toEqual({ own: 1, other: null });
    cue = nextTurnCue(nextTurnCue(cue, turn(2), 0), turn(0), 0);
    expect(cue.own).toBe(2);
    expect(nextTurnCue({ own: 2, other: 3 }, ended, 0)).toEqual({ own: 2, other: null });
  });

  it('a spectator never gets an own turn', () => {
    expect(nextTurnCue(NO_TURN_CUE, turn(0), null)).toEqual({ own: 0, other: 0 });
  });

  it('bots and stand-in bots think, people do not', () => {
    expect(thinks('bot')).toBe(true);
    expect(thinks('substitute')).toBe(true);
    expect(thinks('human')).toBe(false);
    expect(thinks(undefined)).toBe(false);
  });
});

describe('turn banner and «думає…»', () => {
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
    vi.restoreAllMocks();
  });

  it('shows «Твій хід» for TURN_BANNER_MS on each new own turn and buzzes once', () => {
    const buzz = vi.spyOn(audio(), 'haptic').mockImplementation(() => undefined);
    const render = (own: number) =>
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <TurnBanner own={own} />
          </I18nProvider>,
        ),
      );
    render(0);
    expect(host.querySelector('[data-testid="turn-banner"]')).toBeNull();
    expect(buzz).not.toHaveBeenCalled();
    render(1);
    const banner = host.querySelector('[data-testid="turn-banner"]');
    expect(banner?.textContent).toBe('Твій хід');
    expect(banner?.getAttribute('aria-hidden')).toBe('true');
    expect(buzz).toHaveBeenCalledWith(TURN_HAPTIC_MS);
    act(() => vi.advanceTimersByTime(TURN_BANNER_MS));
    expect(host.querySelector('[data-testid="turn-banner"]')).toBeNull();
    render(2);
    expect(host.querySelector('[data-testid="turn-banner"]')).not.toBeNull();
    expect(buzz).toHaveBeenCalledTimes(2);
  });

  it('«думає…» only beside a bot whose turn plays, never beside a person or the viewer', () => {
    const state = {
      status: 'playing',
      turn: { seat: 1 },
      seats: [0, 1, 2].map((seat) => ({ seat, cash: 300, role: null, status: 'active' })),
    } as unknown as State;
    const presence = new Map<number, SeatPresence>([
      [0, { seat: 0, control: 'human', connected: true } as SeatPresence],
      [1, { seat: 1, control: 'bot', connected: true } as SeatPresence],
      [2, { seat: 2, control: 'human', connected: true } as SeatPresence],
    ]);
    const render = (thinking: number | null) =>
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <PlayerPanel state={state} you={0} presence={presence} thinking={thinking} />
          </I18nProvider>,
        ),
      );
    const thinkingSeats = () =>
      [...host.querySelectorAll<HTMLElement>('[data-thinking="true"]')].map(
        (li) => li.dataset['seat'],
      );
    render(1);
    expect(thinkingSeats()).toEqual(['1']);
    expect(host.querySelector('[data-testid="thinking"]')?.textContent).toBe('думає…');
    render(2);
    expect(thinkingSeats()).toEqual([]);
    render(0);
    expect(thinkingSeats()).toEqual([]);
    render(null);
    expect(host.querySelector('[data-testid="thinking"]')).toBeNull();
  });
});
