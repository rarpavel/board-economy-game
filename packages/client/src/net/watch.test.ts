// @vitest-environment jsdom
/** Spec §25 З930: what a watcher's join sends, what it does with a refusal, and that this tab's own seat stays. */
import { afterEach, expect, it, vi } from 'vitest';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { openWatch, watchClosed, watchFailure } from './watch.ts';

const joinById = vi.fn();
vi.mock('./roomSdk.ts', () => ({
  roomSdk: () =>
    Promise.resolve({
      Client: class {
        auth = { token: '' };
        joinById = joinById;
      },
    }),
}));

function room() {
  const on: { message: Map<string, (m: unknown) => void>; leave: (code: number) => void } = {
    message: new Map(),
    leave: () => undefined,
  };
  return {
    on,
    reconnection: { enabled: true, isReconnecting: false },
    connection: { isOpen: true },
    ping: vi.fn(),
    send: vi.fn(),
    leave: vi.fn(),
    onMessage: (type: string, f: (m: unknown) => void) => on.message.set(type, f),
    onDrop: () => undefined,
    onLeave: (f: (code: number) => void) => (on.leave = f),
  };
}

afterEach(() => vi.restoreAllMocks());

it('joins as a spectator and never as a seat', async () => {
  const r = room();
  joinById.mockResolvedValue(r);
  const h = { onMessage: vi.fn(), onEnd: vi.fn() };
  const link = await openWatch('ws://x', 'm1', h, 'token');
  expect(joinById).toHaveBeenCalledWith('m1', {
    protocolVersion: PROTOCOL_VERSION,
    matchId: 'm1',
    spectate: true,
  });
  expect(r.reconnection.enabled).toBe(false);

  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  r.on.message.get('watchSeats')?.({ type: 'watchSeats', seats: [] });
  r.on.message.get('state')?.({ type: 'state', state: 'broken' });
  expect(h.onMessage).toHaveBeenCalledTimes(1);

  link.leave();
  expect(r.leave).toHaveBeenCalledWith(true);
  r.on.leave(4107);
  expect(h.onEnd).not.toHaveBeenCalled();
  expect(r.send).not.toHaveBeenCalled();
});

it('tells the end once', async () => {
  const r = room();
  joinById.mockResolvedValue(r);
  const onEnd = vi.fn();
  await openWatch('ws://x', 'm1', { onMessage: vi.fn(), onEnd }, null);
  r.on.leave(4107);
  r.on.leave(1006);
  expect(onEnd.mock.calls).toEqual([['ended']]);
});

it('tries again only where trying helps', () => {
  expect(watchFailure({ code: 403 })).toBe('refused');
  expect(watchFailure({ code: 426 })).toBe('refused');
  expect(watchFailure({ code: 522 })).toBe('refused');
  expect(watchFailure({ code: 503 })).toBe('network');
  expect(watchFailure(new TypeError('failed to fetch'))).toBe('network');
  expect(watchClosed(4103)).toBe('replaced');
  expect(watchClosed(4105)).toBe('network');
});
