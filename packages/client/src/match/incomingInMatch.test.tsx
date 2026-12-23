// @vitest-environment jsdom
/**
 * Scenario audit r2 group 4 M-2: a friend request sent during the match by someone at this table shows in the match
 * (the list is asked again every 30 s), not only on the hub afterwards.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyMessage, emptySession, type RoomSession } from '../net/session.ts';
import { INCOMING_EVERY_MS, usePeople } from './usePeople.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MATCH = '0f8fad5b-d9cb-469f-a165-70867728950e';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.setItem('rollisle.session', 'tok');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  localStorage.clear();
  vi.useRealTimers();
});

const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await act(async () => vi.advanceTimersByTimeAsync(0));
};

function session(): RoomSession {
  const s = { ...emptySession(MATCH), welcome: { seat: 0 } } as unknown as RoomSession;
  return applyMessage(s, {
    type: 'players',
    seats: [
      { seat: 0, userId: 'me', nick: 'Я', tag: 1 },
      { seat: 1, userId: 'u-1', nick: 'Оля', tag: 42 },
      { seat: 2, userId: 'u-2', nick: 'Макс', tag: 7 },
    ],
  });
}

let seen: readonly number[] = [];
function Probe({ s, fetchFn }: { s: RoomSession; fetchFn: typeof fetch }) {
  seen = usePeople(s, fetchFn).incomingSeats.map((p) => p.seat);
  return null;
}

describe('a friend request during the match', () => {
  it('is found on the next check and names the seat', async () => {
    let incoming: unknown[] = [];
    const f = vi.fn<typeof fetch>(async () =>
      Response.json({ code: 'ABCD', tag: 1, friends: [], incoming }),
    );
    const s = session();
    act(() => root.render(<Probe s={s} fetchFn={f} />));
    await flush();
    expect(seen).toEqual([]);
    incoming = [
      { id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', fromUserId: 'u-2', nick: 'Макс', tag: 7 },
    ];
    await act(async () => vi.advanceTimersByTimeAsync(INCOMING_EVERY_MS));
    await flush();
    expect(f.mock.calls.length).toBe(2);
    expect(seen).toEqual([2]);
  });

  it('a request from someone who is not at this table is not this match’s', async () => {
    const f = vi.fn<typeof fetch>(async () =>
      Response.json({
        code: 'ABCD',
        tag: 1,
        friends: [],
        incoming: [
          {
            id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
            fromUserId: 'u-elsewhere',
            nick: 'Ніна',
            tag: 3,
          },
        ],
      }),
    );
    const s = session();
    act(() => root.render(<Probe s={s} fetchFn={f} />));
    await flush();
    expect(seen).toEqual([]);
  });
});
