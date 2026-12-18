// @vitest-environment jsdom
/** Issue 237 (D208): «в оплаті» in the waiting room, the held start, and the slot released after 2 min. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { PAYING_RELEASED_CLOSE_CODE, type ServerMessage } from '@rollisle/protocol';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { leaveReason } from '../net/connection.ts';
import { applyMessage, emptySession } from '../net/session.ts';
import { WaitingRoom } from './WaitingRoom.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LOBBY: Extract<ServerMessage, { type: 'lobby' }> = {
  type: 'lobby',
  code: 'ABC234',
  host: 0,
  you: 0,
  seats: 3,
  members: [
    { slot: 0, connected: true },
    { slot: 1, connected: true },
  ],
};

describe('paying', () => {
  it('the session keeps the last list; the close code reads as released', () => {
    let s = emptySession('m1');
    expect(s.paying).toEqual({ slots: [], startInMs: null });
    s = applyMessage(s, { type: 'paying', slots: [1], startInMs: 90_000 });
    expect(s.paying).toEqual({ slots: [1], startInMs: 90_000 });
    s = applyMessage(s, { type: 'paying', slots: [], startInMs: null });
    expect(s.paying).toEqual({ slots: [], startInMs: null });
    expect(leaveReason(PAYING_RELEASED_CLOSE_CODE)).toBe('payingReleased');
  });

  it('marks the paying seat and says the start waits, with no countdown', () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    const render = (paying?: { slots: number[]; startInMs: number | null }) =>
      act(() =>
        root.render(
          <I18nProvider locale="uk">
            <WaitingRoom
              lobby={LOBBY}
              link="https://x/r/ABC234"
              onStart={() => undefined}
              onKick={() => undefined}
              onLeave={() => undefined}
              {...(paying === undefined ? {} : { paying })}
            />
          </I18nProvider>,
        ),
      );
    render();
    expect(host.querySelector('[data-testid="seat-paying"]')).toBeNull();
    expect(host.querySelector('[data-testid="paying-hold"]')).toBeNull();

    render({ slots: [1], startInMs: null });
    const seats = [...host.querySelectorAll('[data-testid="seat"]')];
    expect(seats[1]?.querySelector('[data-testid="seat-paying"]')?.textContent).toBe('в оплаті');
    expect(seats[0]?.querySelector('[data-testid="seat-paying"]')).toBeNull();
    expect(host.querySelector('[data-testid="paying-hold"]')).toBeNull();

    render({ slots: [1], startInMs: 90_000 });
    const hold = host.querySelector('[data-testid="paying-hold"]')?.textContent ?? '';
    expect(hold).toBe('Старт чекає, поки триває оплата. Не довше 2 хвилин');
    expect(hold).not.toMatch(/\d:\d\d|90/);
    act(() => root.unmount());
  });
});
