/**
 * Scenario audit group 3 H3: every screen learns whose «Запас» runs down (`zapasRun` after each `timers`), so the
 * others see it tick instead of a frozen number while a player thinks.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 11_000 + (process.pid % 1000);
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
  'zapasRun',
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

describe('zapasRun', () => {
  it('names the deciding seat to everyone, after its free time', async () => {
    const { a, b, matchId } = await startTwoHumans();
    // Role pick by timeout, then the first turn waits for its seat's roll.
    shift(matchId, 25_000);
    const turn = await until(() => last(a, 'state')?.state.turn ?? undefined, 'first turn');
    const run = await until(() => {
      const r = last(a, 'zapasRun');
      return r?.seat === turn.seat ? r : undefined;
    }, 'zapasRun of the turn seat');
    // The free 12 s (and the animation) come first: the run starts later, never earlier than now.
    expect(run.inMs).toBeGreaterThan(0);
    expect(run.inMs).toBeLessThanOrEqual(60_000);
    // Each `timers` is followed by its `zapasRun`.
    const types = a.inbox.map((m) => m.type).filter((t) => t === 'timers' || t === 'zapasRun');
    expect(types.at(-1)).toBe('zapasRun');
    await until(() => (last(b, 'zapasRun')?.seat === turn.seat ? true : undefined), 'B sees it');
    await a.room.leave();
    await b.room.leave();
  }, 30_000);
});
