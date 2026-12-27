/**
 * Code security audit r4 L1 (spec §25 З381, D641) on a real server with guest sessions: a member who voted for the
 * rematch holds a seat until the rematch room is made, so a sign-in that would merge (or a deletion that would remove)
 * that guest is refused like during the match, and the rematch seat is not left to nobody.
 */
import { randomUUID } from 'node:crypto';
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS } from './rematch.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 17_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'timers',
  'events',
  'presence',
  'notice',
  'accepted',
  'rejected',
  'rematch',
  'rematchRoom',
  'playOnOffer',
  'lobbyNicks',
  'selfAlias',
  'players',
];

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
  MatchRoom.botDelayMs = 10;
  server = createGameServer({ auth });
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.botDelayMs = BOT_DELAY_MS;
  MatchRoom.resultsWindowMs = RESULTS_WINDOW_MS;
  MatchRoom.rematchWindowMs = REMATCH_WINDOW_MS;
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly token: string;
  readonly room: Room;
  readonly inbox: Msg[];
}

async function guest(body: object = {}): Promise<{ token: string; id: string; nick: string }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { token: string; user: { id: string; nick: string } };
  return { token: json.token, id: json.user.id, nick: json.user.nick };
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

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 500; i++) {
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

function act(p: Player, seat: number, action: unknown): void {
  p.room.send('action', { clientActionId: randomUUID(), seatId: seat, action });
}

const holds = (id: string): boolean => [...MatchRoom.live].some((r) => r.holdsSeat(id));

describe('a rematch vote holds the seat (D641)', () => {
  it('the member who voted holds a seat until the rematch room is made; one who did not, not', async () => {
    MatchRoom.resultsWindowMs = 5_000;
    MatchRoom.rematchWindowMs = 1_000;
    const x = await guest();
    const y = await guest();
    const a = track(
      x.token,
      await client(x.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
    );
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = track(
      y.token,
      await client(y.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'both in');
    a.room.send('host', { type: 'start' });
    const seats: number[] = [];
    for (const p of [a, b]) {
      const seat = (await until(() => last(p, 'welcome'), 'welcome')).seat;
      if (seat === null) throw new Error('no seat');
      seats.push(seat);
      const st = await until(() => last(p, 'state'), 'state');
      act(p, seat, { type: 'PICK_ROLE', role: st.state.rolePick?.offers[seat]?.[0] });
    }
    const [seatA, seatB] = seats as [number, number];
    // Both surrender: the bot wins, the match ends.
    for (let i = 0; i < 200 && last(a, 'state')?.state.status !== 'finished'; i++) {
      act(a, seatA, { type: 'FORFEIT' });
      act(b, seatB, { type: 'FORFEIT' });
      await new Promise((r) => setTimeout(r, 20));
    }
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    expect(holds(x.id)).toBe(false);
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'rematch broadcast');
    expect(holds(x.id)).toBe(true);
    expect(holds(y.id)).toBe(false);
    // The window ends with one ready member: the rematch room seats them by user, and holds the seat there.
    const next = (await until(() => last(a, 'rematchRoom'), 'rematchRoom')).roomId;
    expect(next).not.toBe(a.room.roomId);
    expect(holds(x.id)).toBe(true);
    for (const p of [a, b]) await p.room.leave();
  });
});
