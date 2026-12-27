/** Scenario audit r6 group 1 M-1 (spec §25 З402): a host command tapped while the socket is down is not queued. */
import { describe, expect, it } from 'vitest';
import { RoomConnection, socketLive } from './connection.ts';

interface FakeRoom {
  connection: { isOpen: boolean };
  reconnection: { isReconnecting: boolean };
  sent: unknown[];
  send(type: string, message: unknown): void;
}

function connectionOver(room: FakeRoom): RoomConnection {
  // The constructor is private (connections come from create/join); the fake room stands in for the SDK's.
  const conn = Object.create(RoomConnection.prototype) as RoomConnection;
  Object.defineProperty(conn, 'room', { value: room });
  return conn;
}

function fakeRoom(isOpen: boolean, isReconnecting: boolean): FakeRoom {
  const sent: unknown[] = [];
  return {
    connection: { isOpen },
    reconnection: { isReconnecting },
    sent,
    send: (type, message) => void sent.push([type, message]),
  };
}

describe('host commands offline (З402)', () => {
  it('only an open socket that is not reconnecting is live', () => {
    expect(socketLive(fakeRoom(true, false))).toBe(true);
    expect(socketLive(fakeRoom(false, false))).toBe(false);
    expect(socketLive(fakeRoom(true, true))).toBe(false);
    expect(socketLive({ connection: undefined, reconnection: { isReconnecting: false } })).toBe(
      false,
    );
  });

  it('a tapped «Старт» is sent online and dropped while the socket is down or reconnecting', () => {
    const live = fakeRoom(true, false);
    expect(connectionOver(live).tapHost({ type: 'start' })).toBe(true);
    expect(live.sent).toHaveLength(1);
    for (const room of [fakeRoom(false, false), fakeRoom(true, true)]) {
      expect(connectionOver(room).tapHost({ type: 'start' })).toBe(false);
      expect(room.sent).toEqual([]);
    }
  });

  it('the solo start the app sends by itself still goes to the SDK (it holds it over a short drop)', () => {
    const down = fakeRoom(false, false);
    connectionOver(down).sendHost({ type: 'start' });
    expect(down.sent).toHaveLength(1);
  });
});
