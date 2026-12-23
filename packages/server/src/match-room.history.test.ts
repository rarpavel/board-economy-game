/**
 * Scenario audit r1 group 3 M1: one who comes back (reload, drop, new tab) gets `history`, the room's last events,
 * right after the state, so the match journal does not start empty. A fresh start has nothing to send yet.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 13_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'presence',
  'timers',
  'events',
  'accepted',
  'rejected',
  'notice',
  'history',
];

let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { room, inbox };
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function last<T extends Msg['type']>(p: Player, type: T): Extract<Msg, { type: T }> | undefined {
  for (let i = p.inbox.length - 1; i >= 0; i--) {
    const m = p.inbox[i];
    if (m?.type === type) return m as Extract<Msg, { type: T }>;
  }
  return undefined;
}

/** Room time moved ahead by a growing offset: match timers and the Colyseus clock that wakes them. */
let offset = 0;
let restoreClock: (() => void) | null = null;
function shift(roomId: string, ms: number): void {
  const room = matchMaker.getLocalRoomById(roomId);
  if (room === undefined) throw new Error('room not in this process');
  const clock = room.clock as unknown as { now: () => number };
  if (restoreClock === null) {
    const clockNow = clock.now;
    clock.now = () => clockNow() + offset;
    restoreClock = () => {
      clock.now = clockNow;
    };
  }
  offset += ms;
  MatchRoom.now = () => Date.now() + offset;
}
afterEach(() => {
  restoreClock?.();
  restoreClock = null;
  offset = 0;
  MatchRoom.now = () => Date.now();
});

function seatOf(
  p: Player,
  seat: number,
): Extract<Msg, { type: 'presence' }>['seats'][number] | undefined {
  return last(p, 'presence')?.seats.find((s) => s.seat === seat);
}

async function startTwoHumans(): Promise<{
  a: Player;
  b: Player;
  seatA: number;
  seatB: number;
  tokenB: string;
  matchId: string;
}> {
  const a = track(
    await new Client(ENDPOINT).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
  );
  const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
  const b = track(
    await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  const joined = await until(() => last(b, 'joined'), 'joined B');
  await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
  a.room.send('host', { type: 'start' });
  const wb = await until(() => last(b, 'welcome'), 'welcome B');
  const wa = await until(() => last(a, 'welcome'), 'welcome A');
  if (wb.seat === null || wa.seat === null) throw new Error('no seat');
  return {
    a,
    b,
    seatA: wa.seat,
    seatB: wb.seat,
    tokenB: joined.seatToken,
    matchId: joined.matchId,
  };
}

describe('history after a return', () => {
  it('the returning seat gets the last events after its state', async () => {
    const { a, b, seatB, tokenB, matchId } = await startTwoHumans();
    // Some turns go by, so the room has events to tell.
    for (let i = 0; i < 6; i++) {
      shift(matchId, 30_000);
      await new Promise((r) => setTimeout(r, 60));
    }
    await b.room.leave(false);
    await until(() => (seatOf(a, seatB)?.connected === false ? true : undefined), 'B down');
    const back = track(
      await new Client(ENDPOINT).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        seatToken: tokenB,
      }),
    );
    const history = await until(() => last(back, 'history'), 'history');
    expect(history.batches.length).toBeGreaterThan(0);
    expect(
      history.batches
        .flatMap((b) => b.events)
        .some((e) => e.type === 'ROLES_RESOLVED' || e.type === 'TURN_STARTED'),
    ).toBe(true);
    const stateAt = back.inbox.findIndex((m) => m.type === 'state');
    expect(stateAt).toBeGreaterThan(-1);
    expect(back.inbox.indexOf(history)).toBeGreaterThan(stateAt);
    expect(history.seq).toBe(last(back, 'state')?.state.seq);
    await a.room.leave();
    await back.room.leave();
  }, 30_000);
});
