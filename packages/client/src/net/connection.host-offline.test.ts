/** Scenario audit r6 group 1 M-1 (spec §25 З402): host commands are not queued while the socket is down. */
import { describe, expect, it } from 'vitest';
import { socketLive } from './connection.ts';

describe('socketLive', () => {
  it('only an open socket that is not reconnecting is live', () => {
    expect(
      socketLive({ connection: { isOpen: true }, reconnection: { isReconnecting: false } }),
    ).toBe(true);
    expect(
      socketLive({ connection: { isOpen: false }, reconnection: { isReconnecting: false } }),
    ).toBe(false);
    expect(
      socketLive({ connection: { isOpen: true }, reconnection: { isReconnecting: true } }),
    ).toBe(false);
    expect(socketLive({ connection: undefined, reconnection: { isReconnecting: false } })).toBe(
      false,
    );
  });
});
