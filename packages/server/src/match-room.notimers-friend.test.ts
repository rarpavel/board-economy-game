/**
 * Spec §25 З101 (D361, code audit r2 M1): «Без таймерів» is a solo setting (Р6-К5). A friend called in (#99) brings
 * the ordinary timers, so an idle friend with an open tab cannot hold the match forever; a restart keeps them.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import type { SeatId } from '@rollisle/engine';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { matchSetup } from './deal.ts';
import { MatchRoom } from './match-room.ts';
import { RoomSnapshot, roomSnapshot } from './room-snapshot.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';
import { RoomTimers } from './timers.ts';

type Msg = ServerMessage;
const PORT = 14_500 + (process.pid % 500);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'presence', 'timers', 'notice', 'rejected'];
const invites = new Map<string, { matchId: string; seat: number }>();

let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
  MatchRoom.invites = {
    claim: async (id, matchId) => {
      const i = invites.get(id);
      if (i === undefined || i.matchId !== matchId) return null;
      invites.delete(id);
      return i.seat;
    },
  };
});
afterAll(async () => {
  MatchRoom.invites = null;
  await server.gracefullyShutdown(false);
});
const open: Room[] = [];
afterEach(async () => {
  for (const r of open.splice(0)) await r.leave().catch(() => undefined);
});

function track(room: Room): Msg[] {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  open.push(room);
  return inbox;
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function last<T extends Msg['type']>(inbox: Msg[], type: T): Extract<Msg, { type: T }> | undefined {
  for (let i = inbox.length - 1; i >= 0; i--) {
    const m = inbox[i];
    if (m?.type === type) return m as Extract<Msg, { type: T }>;
  }
  return undefined;
}

interface Internals {
  readonly timers: RoomTimers | null;
}

describe('«Без таймерів» with a friend called in (spec §25 З101)', () => {
  it('the ordinary timers run from the call: «Запас» and a decision deadline', async () => {
    const hostRoom = await new Client(ENDPOINT).create(MATCH_ROOM, {
      protocolVersion: PROTOCOL_VERSION,
      seats: 3,
    });
    const host = track(hostRoom);
    await until(() => last(host, 'lobby'), 'lobby');
    hostRoom.send('host', { type: 'settings', settings: { noTimers: true } });
    await until(
      () => (last(host, 'lobby')?.settings?.noTimers === true ? true : undefined),
      'noTimers',
    );
    hostRoom.send('host', { type: 'start' });
    const presence = await until(() => last(host, 'presence'), 'presence');
    const room = matchMaker.getLocalRoomById(hostRoom.roomId) as unknown as MatchRoom;
    const timers = (room as unknown as Internals).timers;
    if (timers === null) throw new Error('no timers');
    expect(timers.noTimers).toBe(true);
    expect(timers.zapasLeft()).toEqual([]);

    const seat = presence.seats.find((x) => x.control === 'bot')?.seat as SeatId | undefined;
    if (seat === undefined) throw new Error('no bot seat');
    invites.set('Friend0301', { matchId: room.roomId, seat });
    const friend = track(
      await new Client(ENDPOINT).joinById(room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: room.roomId,
        invite: 'Friend0301',
      }),
    );
    await until(() => last(friend, 'welcome'), 'welcome');
    expect(timers.noTimers).toBe(false);
    expect(timers.zapasLeft().length).toBe(3);
    expect(timers.zapasLeft().every((z) => z.msLeft > 0)).toBe(true);
    expect(timers.snapshot().timersOn).toBe(true);
  });

  it('a restart keeps the timers on; a solo «Без таймерів» match stays without them', () => {
    const setup = matchSetup(3, { noTimers: true });
    expect(setup.timing.noTimers).toBe(true);
    const t = new RoomTimers(setup.settings, 0, setup.timing);
    const plain = RoomSnapshot.parse(roomSnapshot(t.snapshot()));
    expect(plain.timersOn).toBe(false);
    expect(RoomTimers.restore(setup.settings, 0, plain, setup.timing).noTimers).toBe(true);

    t.timersOn(1_000);
    expect(t.noTimers).toBe(false);
    // D220 counts from the call, not from the start of the solo match.
    expect(t.realTimeMs).toBe(0);
    const snap = RoomSnapshot.parse(roomSnapshot(t.snapshot()));
    expect(snap.timersOn).toBe(true);
    const back = RoomTimers.restore(
      setup.settings,
      5_000,
      { ...snap, realMs: 7_000 },
      setup.timing,
    );
    expect(back.noTimers).toBe(false);
    // Real time since the call carries over a restart; it is not reset again.
    expect(back.realTimeMs).toBe(7_000);
    // An older snapshot without the field loads as before.
    const older: Record<string, unknown> = { ...snap };
    delete older['timersOn'];
    expect(RoomSnapshot.parse(older).timersOn).toBe(false);
  });
});
