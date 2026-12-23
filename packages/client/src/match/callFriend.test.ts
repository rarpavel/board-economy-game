import { describe, expect, it, vi } from 'vitest';
import type { State } from '../board/model.ts';
import { joinFailure } from '../net/connection.ts';
import { callFromUrl, createCallLink, openCall } from '../net/invite.ts';
import { callableSeats } from './callFriend.ts';
import type { SeatPresence } from './presence.ts';

const state = (over: Record<string, unknown> = {}): State =>
  ({
    status: 'playing',
    round: 2,
    settings: { matchLimitMin: 20 },
    seats: [
      { seat: 0, status: 'active' },
      { seat: 1, status: 'active' },
      { seat: 2, status: 'active' },
      { seat: 3, status: 'bankrupt' },
    ],
    ...over,
  }) as unknown as State;

const presence = new Map<number, SeatPresence>(
  (
    [
      [0, 'human'],
      [1, 'bot'],
      [2, 'substitute'],
      [3, 'bot'],
    ] as const
  ).map(([seat, control]) => [seat, { seat, control, connected: true } as unknown as SeatPresence]),
);

describe('callableSeats (D19, issue 99 decision 4)', () => {
  // D19 ✎ З35: open while the match clock is under half of the limit (10:00 of 20, 20:00 of 40).
  const HALF = 10 * 60_000;

  it('offers only active bot seats, not substitutes, while the clock is under half of the limit', () => {
    expect([...callableSeats(state(), presence, 0, false, 0)]).toEqual([1]);
    expect([...callableSeats(state({ round: 9 }), presence, 0, false, HALF - 1)]).toEqual([1]);
    expect(callableSeats(state(), presence, 0, false, HALF).size).toBe(0);
    expect([
      ...callableSeats(state({ settings: { matchLimitMin: 40 } }), presence, 0, false, HALF),
    ]).toEqual([1]);
  });

  it('nothing for a spectator, in «Перша гра», or once the match is over', () => {
    expect(callableSeats(state(), presence, null, false, 0).size).toBe(0);
    expect(callableSeats(state(), presence, 0, true, 0).size).toBe(0);
    expect(callableSeats(state({ status: 'finished' }), presence, 0, false, 0).size).toBe(0);
  });
});

describe('«Покликати друга» links', () => {
  it('reads /c/{id} only', () => {
    expect(callFromUrl('/c/AbCd123456')).toBe('AbCd123456');
    expect(callFromUrl('/c/AbCd123456/')).toBe('AbCd123456');
    expect(callFromUrl('/c/short')).toBeNull();
    expect(callFromUrl('/r/AbCd123456')).toBeNull();
  });

  it('creates a link for a seat; 409 reads as notCallable, anything else as failed', async () => {
    const ok = vi.fn<typeof fetch>(async () =>
      Response.json({ id: 'AbCd123456', path: '/c/AbCd123456' }),
    );
    expect(await createCallLink('http://s', 'tok', 'm1', 2, 'https://x', ok)).toEqual({
      link: 'https://x/c/AbCd123456',
    });
    expect(JSON.parse(String(ok.mock.calls[0]?.[1]?.body))).toEqual({
      kind: 'call_friend',
      roomId: 'm1',
      seat: 2,
    });
    const late = vi.fn<typeof fetch>(async () =>
      Response.json({ error: 'notCallable' }, { status: 409 }),
    );
    expect(await createCallLink('', 'tok', 'm1', 2, '', late)).toEqual({ refused: 'notCallable' });
    const odd = vi.fn<typeof fetch>(async () => Response.json({ path: '/elsewhere' }));
    expect(await createCallLink('', 'tok', 'm1', 2, '', odd)).toEqual({ refused: 'failed' });
    expect(await createCallLink('', null, 'm1', 2, '', ok)).toEqual({ refused: 'failed' });
  });

  it('opens a link into its match id; 404 is null, 401 throws for withGuest', async () => {
    const ok = vi.fn<typeof fetch>(async () =>
      Response.json({ kind: 'call_friend', matchId: 'abc_123' }),
    );
    expect(await openCall('http://s', 'tok', 'AbCd123456', ok)).toBe('abc_123');
    expect(ok.mock.calls[0]?.[0]).toBe('http://s/api/invites/AbCd123456');
    const gone = vi.fn<typeof fetch>(async () => new Response(null, { status: 404 }));
    expect(await openCall('', 'tok', 'AbCd123456', gone)).toBeNull();
    const room = vi.fn<typeof fetch>(async () => Response.json({ kind: 'link', code: 'ABCD34' }));
    expect(await openCall('', 'tok', 'AbCd123456', room)).toBeNull();
    const stale = vi.fn<typeof fetch>(async () => new Response(null, { status: 401 }));
    await expect(openCall('', 'tok', 'AbCd123456', stale)).rejects.toMatchObject({ code: 401 });
    expect(await openCall('', 'tok', '../x', ok)).toBeNull();
  });

  it('the room refusing the invite reads as inviteGone; a blocked room stays roomGone', () => {
    expect(joinFailure({ code: 403, message: 'invite unavailable' })).toBe('inviteGone');
    expect(joinFailure({ code: 403, message: 'room unavailable' })).toBe('roomGone');
  });
});
