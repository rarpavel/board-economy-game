/** Substitute, disconnect budget and «Я тут» in a live room (#67), over a real Colyseus server. */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import type { MatchState } from '@rollisle/engine';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 25_000 + (process.pid % 1000);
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

describe('substitute in the room (#67)', () => {
  it('presence on start; a drop → substitute after 30 s; a reconnect returns the seat', async () => {
    const { a, b, seatB, tokenB, matchId } = await startTwoHumans();
    const p0 = await until(() => last(a, 'presence'), 'presence');
    expect(p0.seats.filter((s) => s.control === 'human')).toHaveLength(2);
    expect(p0.seats.filter((s) => s.control === 'bot')).toHaveLength(1);
    expect(p0.seats.every((s) => s.connected)).toBe(true);
    expect(last(b, 'presence')).toEqual(p0);

    // B closes the tab.
    // Not consented: a closed tab, not «Вийти» (D243, which gives the seat to the substitute at once, spec §25 З150).
    await b.room.leave(false);
    await until(() => (seatOf(a, seatB)?.connected === false ? true : undefined), 'B disconnected');
    expect(seatOf(a, seatB)?.control).toBe('human');

    shift(matchId, 31_000);
    await until(
      () => (seatOf(a, seatB)?.control === 'substitute' ? true : undefined),
      'B substituted',
    );

    // B comes back with its seat token: the seat is B's again.
    const b2 = track(
      await new Client(ENDPOINT).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        seatToken: tokenB,
      }),
    );
    await until(() => (seatOf(a, seatB)?.control === 'human' ? true : undefined), 'B back');
    expect(seatOf(a, seatB)?.connected).toBe(true);
    expect(seatOf(b2, seatB)).toEqual({ seat: seatB, control: 'human', connected: true });

    // «Я тут» when the seat is the player's changes nothing; a malformed seat command is rejected.
    b2.room.send('seat', { type: 'imBack' });
    b2.room.send('seat', { type: 'hello' });
    expect((await until(() => last(b2, 'rejected'), 'rejected')).code).toBe('INVALID_MESSAGE');
    expect(seatOf(b2, seatB)?.control).toBe('human');
    await a.room.leave();
    await b2.room.leave();
  });

  it('every human of a 2-human room gone for 2 min ends the match (SYS_NO_HUMANS)', async () => {
    const { a, b, matchId } = await startTwoHumans();
    await until(() => last(a, 'presence'), 'presence');
    await a.room.leave();
    await b.room.leave();
    const room = matchMaker.getLocalRoomById(matchId) as unknown as {
      match: { state: { status: string } } | null;
    };
    shift(matchId, 60_000);
    await new Promise((r) => setTimeout(r, 200));
    expect(room.match?.state.status).not.toBe('finished');
    shift(matchId, 61_000);
    await until(() => (room.match?.state.status === 'finished' ? true : undefined), 'finished');
    const j = (room.match as unknown as { journal: { action: { type: string } }[] }).journal;
    expect(j.some((e) => e.action.type === 'SYS_NO_HUMANS')).toBe(true);
  });

  /** Room internals a test may read (no protocol message tells the frozen «Запас» at an arbitrary moment). */
  interface Internals {
    match: { state: MatchState; journal: { action: { type: string } }[] } | null;
    timers: {
      sync(s: MatchState, now: number): void;
      zapasLeft(): { seat: number; msLeft: number }[];
    };
  }
  const internals = (id: string): Internals =>
    matchMaker.getLocalRoomById(id) as unknown as Internals;

  it("while the budget lasts a dropped turn seat's «Запас» does not burn (D177)", async () => {
    const { a, b, seatA, seatB, matchId } = await startTwoHumans();
    const room = internals(matchId);
    shift(matchId, 11_000); // roles by the timer
    // The first human turn (a bot seat may move first: its 2 s pass with the shifted clock).
    let turn: MatchState['turn'] = null;
    for (let k = 0; k < 50; k++) {
      const t = room.match?.state.status === 'playing' ? room.match.state.turn : null;
      if (t !== null && t !== undefined && (t.seat === seatA || t.seat === seatB)) {
        turn = t;
        break;
      }
      shift(matchId, 3_000);
      await new Promise((r) => setTimeout(r, 30));
    }
    if (turn === null) throw new Error('no human turn');
    const dropper = turn?.seat === seatA ? a : b;
    const seat = turn?.seat === seatA ? seatA : seatB;
    const zapas = (): number | undefined => {
      const m = room.match;
      if (m === null) return undefined;
      room.timers.sync(m.state, MatchRoom.now());
      return room.timers.zapasLeft().find((z) => z.seat === seat)?.msLeft;
    };
    const before = zapas();
    await dropper.room.leave(false); // a drop, not «Вийти» (spec §25 З150)
    const other = dropper === a ? b : a;
    await until(() => (seatOf(other, seat)?.connected === false ? true : undefined), 'dropped');
    shift(matchId, 25_000); // past the free 12 s: «Запас» would burn 13 s
    await new Promise((r) => setTimeout(r, 100));
    expect(room.match?.state.turn?.seat).toBe(seat);
    expect(zapas()).toBe(before);
    await other.room.leave();
  });

  it('two idle turns → substitute; «Я тут» hands the seat back', async () => {
    const { a, b, seatB, matchId } = await startTwoHumans();
    // Nobody acts: turns run out by the timers until B's seat is taken for idling.
    for (let i = 0; i < 80 && seatOf(a, seatB)?.control !== 'substitute'; i++) {
      shift(matchId, 30_000);
      await new Promise((r) => setTimeout(r, 30));
    }
    expect(seatOf(a, seatB)).toEqual({ seat: seatB, control: 'substitute', connected: true });
    b.room.send('seat', { type: 'imBack' });
    await until(() => (seatOf(a, seatB)?.control === 'human' ? true : undefined), 'B back');
    await a.room.leave();
    await b.room.leave();
  });

  it('a solo match does not end when its player drops (Пауза в соло is #68)', async () => {
    const a = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 2,
      }),
    );
    const matchId = (await until(() => last(a, 'joined'), 'joined')).matchId;
    a.room.send('host', { type: 'start' });
    await until(() => last(a, 'presence'), 'presence');
    await a.room.leave();
    const room = internals(matchId);
    shift(matchId, 3 * 60_000);
    await new Promise((r) => setTimeout(r, 200));
    expect(room.match?.journal.some((e) => e.action.type === 'SYS_NO_HUMANS')).toBe(false);
  });
});
