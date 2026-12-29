/** Spec §25 З970: the journal of a live room tells the person's moves from those of the substitute in their seat. */
import { randomUUID } from 'node:crypto';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import type { SeatId } from '@rollisle/engine';
import { MatchRoom } from './match-room.ts';
import type { JournalEntry } from './match.ts';
import { ownMoves, viewerAt } from './meta/match-replay.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 26_000 + (process.pid % 1000);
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

it('a substitute’s moves are not the person’s; what the person does after coming back is', async () => {
  const { a, b, seatB, matchId } = await startTwoHumans();
  const room = matchMaker.getLocalRoomById(matchId) as unknown as {
    match: { journal: readonly JournalEntry[] };
  };
  const seat = seatB as SeatId;
  const sent = (): JournalEntry[] =>
    room.match.journal.filter((e) => e.actor === seat && e.clientActionId !== undefined);
  const own = (): number[] => ownMoves(room.match.journal, seat, viewerAt(seat, null, null), 1);
  // Nobody acts: the substitute takes B's seat for idling and moves in it.
  for (let i = 0; i < 80 && seatOf(a, seatB)?.control !== 'substitute'; i++) {
    shift(matchId, 30_000);
    await new Promise((r) => setTimeout(r, 30));
  }
  for (let i = 0; i < 100 && sent().length === 0; i++) {
    shift(matchId, 3_000);
    await new Promise((r) => setTimeout(r, 30));
  }
  expect(seatOf(a, seatB)?.control).toBe('substitute');
  expect(sent().length).toBeGreaterThan(0);
  expect(own()).toEqual([]);

  b.room.send('seat', { type: 'imBack' });
  await until(() => (seatOf(a, seatB)?.control === 'human' ? true : undefined), 'B back');
  const id = randomUUID();
  b.room.send('action', { clientActionId: id, seatId: seatB, action: { type: 'FORFEIT' } });
  const mine = await until(() => sent().find((e) => e.clientActionId === id), 'the forfeit');
  expect(own()).toEqual([mine.seq]);
  await a.room.leave();
  await b.room.leave();
}, 20_000);
