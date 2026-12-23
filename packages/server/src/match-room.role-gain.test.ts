/**
 * D9 on a real server: when the match ends, each seat whose role gave it money is told the sum for the results
 * line «Роль: +N»; a seat whose role gave nothing gets no message; a member who comes back gets it again.
 */
import { randomUUID } from 'node:crypto';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { legalOptions, pendingDecisions } from '@rollisle/bots';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import type { Match } from './match.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { cryptoRng } from './random.ts';
import { RESULTS_WINDOW_MS } from './rematch.ts';
import { seededRng } from './rng.test-util.ts';
import { roleGains } from './role-gains.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 21_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['lobby', 'welcome', 'state', 'roleGain', 'rejected'];

let server: Server;
let auth: GameAuth;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.reconnectWindowSec = 1;
  MatchRoom.resultsWindowMs = 10_000;
  // Seed 4: seat 0 plays the traveler and passes the start within its first turns.
  MatchRoom.rng = seededRng(4);
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.resultsWindowMs = RESULTS_WINDOW_MS;
  MatchRoom.rng = cryptoRng;
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly token: string;
  readonly room: Room;
  readonly inbox: Msg[];
}

async function guest(): Promise<string> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  return ((await res.json()) as { token: string }).token;
}

function client(token: string): Client {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  return c;
}

function track(token: string, room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { token, room, inbox };
}

async function until<T>(get: () => T | undefined, what: string, tries = 500): Promise<T> {
  for (let i = 0; i < tries; i++) {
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

it('each seat is told what its role gave; nothing for a role that gave nothing; again on return', async () => {
  const [ta, tb] = [await guest(), await guest()];
  const a = track(
    ta,
    await client(ta).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
  );
  const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
  const b = track(
    tb,
    await client(tb).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'both in');
  a.room.send('host', { type: 'start' });
  const bySeat = new Map<number, Player>();
  for (const p of [a, b]) {
    const seat = (await until(() => last(p, 'welcome'), 'welcome')).seat;
    if (seat === null) throw new Error('no seat');
    bySeat.set(seat, p);
  }
  const room = matchMaker.getLocalRoomById(a.room.roomId) as unknown as { match: Match };
  const match = await until(() => room.match ?? undefined, 'match');

  // Both play the first legal option until some role has paid out, then the match ends by a forfeit.
  for (let i = 0; i < 120 && match.state.status !== 'finished'; i++) {
    const s = match.state;
    const paid = s.status === 'playing' && roleGains(match.journal).some((g) => g > 0);
    const p = pendingDecisions(s)[0];
    if (p === undefined) throw new Error(`stuck at seq ${s.seq}`);
    const action = paid ? { type: 'FORFEIT' } : legalOptions(s, p.seat, p.decision)[0];
    bySeat
      .get(p.seat)
      ?.room.send('action', { clientActionId: randomUUID(), seatId: p.seat, action });
    await until(() => (match.state.seq !== s.seq ? true : undefined), `seq after ${s.seq}`);
    // D83: a socket may send 10 messages a second.
    await new Promise((r) => setTimeout(r, 60));
  }
  expect(match.state.status).toBe('finished');

  const gains = roleGains(match.journal);
  expect(gains.some((g) => g > 0)).toBe(true);
  for (const [seat, p] of bySeat) {
    const amount = gains[seat] ?? 0;
    if (amount > 0) {
      expect(await until(() => last(p, 'roleGain'), `roleGain ${seat}`)).toEqual({
        type: 'roleGain',
        amount,
      });
    } else {
      await new Promise((r) => setTimeout(r, 200));
      expect(last(p, 'roleGain')).toBeUndefined();
    }
  }

  // A member who comes back to the results room gets the line again.
  const seat = gains.findIndex((g) => g > 0);
  const who = bySeat.get(seat);
  if (who === undefined) throw new Error('no such seat');
  const roomId = who.room.roomId;
  await who.room.leave();
  const back = track(
    who.token,
    await client(who.token).joinById(roomId, {
      protocolVersion: PROTOCOL_VERSION,
      matchId: roomId,
    }),
  );
  expect(await until(() => last(back, 'roleGain'), 'roleGain again')).toEqual({
    type: 'roleGain',
    amount: gains[seat],
  });
  await back.room.leave();
  for (const p of bySeat.values()) if (p !== who) await p.room.leave();
}, 30_000);
