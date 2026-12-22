/**
 * Scenario audit group 3 H1: a seat that comes back after the substitute played its turns is told how many
 * (notice `botPlayed`, only to that seat, after its welcome); a quick return with no turn played gets nothing.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 33_000 + (process.pid % 1000);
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

describe('«бот зіграв за тебе» after a return', () => {
  it('tells the returning seat how many turns the substitute played', async () => {
    const { a, b, seatB, tokenB, matchId } = await startTwoHumans();
    // A quick drop and return: nothing played, nothing said.
    await b.room.leave(false);
    await until(() => (seatOf(a, seatB)?.connected === false ? true : undefined), 'B down');
    const quick = track(
      await new Client(ENDPOINT).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        seatToken: tokenB,
      }),
    );
    await until(() => last(quick, 'welcome'), 'welcome quick');
    await new Promise((r) => setTimeout(r, 100));
    expect(quick.inbox.some((m) => m.type === 'notice' && m.notice.kind === 'botPlayed')).toBe(
      false,
    );

    await quick.room.leave(false);
    await until(() => (seatOf(a, seatB)?.connected === false ? true : undefined), 'B down again');
    shift(matchId, 31_000);
    await until(
      () => (seatOf(a, seatB)?.control === 'substitute' ? true : undefined),
      'substituted',
    );
    // Time runs until a turn of B's seat has been played by the substitute and passed on.
    let sawB = false;
    for (let i = 0; i < 60; i++) {
      const turn = last(a, 'state')?.state.turn?.seat ?? null;
      if (turn === seatB) sawB = true;
      else if (sawB && turn !== null) break;
      shift(matchId, 30_000);
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(sawB).toBe(true);

    const back = track(
      await new Client(ENDPOINT).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        seatToken: tokenB,
      }),
    );
    const welcomeAt = await until(() => {
      const i = back.inbox.findIndex((m) => m.type === 'welcome');
      return i === -1 ? undefined : i;
    }, 'welcome back');
    const notice = await until(
      () => back.inbox.find((m) => m.type === 'notice' && m.notice.kind === 'botPlayed'),
      'botPlayed',
    );
    expect(back.inbox.indexOf(notice)).toBeGreaterThan(welcomeAt);
    if (notice.type !== 'notice' || notice.notice.kind !== 'botPlayed')
      throw new Error('not botPlayed');
    expect(notice.notice.turns).toBeGreaterThanOrEqual(1);
    // Only the returning seat hears it.
    expect(a.inbox.some((m) => m.type === 'notice' && m.notice.kind === 'botPlayed')).toBe(false);
    await a.room.leave();
    await back.room.leave();
  }, 30_000);
});
