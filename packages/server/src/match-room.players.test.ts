/**
 * #110 decision 9 on a real server with guest sessions: `players` gives the members with a seat the nick and tag of
 * each human seat (a 13–17 player's are the alias of this match, D191, D431) and their own user id, the others only by
 * a seat reference (D771); spectators never get it.
 */
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { aliasLocale, minorAlias } from './accounts/minor-alias.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 16_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'presence', 'notice'];

let server: Server;
let auth: GameAuth;
beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  server = createGameServer({ auth });
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.auth = null;
  await server.gracefullyShutdown(false);
});

interface Player {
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

function client(token: string | null): Client {
  const c = new Client(ENDPOINT);
  if (token !== null) c.auth.token = token;
  return c;
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of [...TYPES, 'players'])
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { room, inbox };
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

describe('players (#110 decision 9)', () => {
  it('members get a reference, nick and tag per human seat, a user id only for their own; a minor has an alias; spectators get nothing', async () => {
    const adult = await guest();
    const minor = await guest({ minorUntil: `${new Date().getUTCFullYear() + 3}-07-01` });
    const a = track(
      await client(adult.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
    );
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = track(
      await client(minor.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'both in');
    expect(a.inbox.some((m) => m.type === 'players')).toBe(false); // nothing before the start
    a.room.send('host', { type: 'start' });

    const seatA = (await until(() => last(a, 'welcome'), 'welcome A')).seat;
    const seatB = (await until(() => last(b, 'welcome'), 'welcome B')).seat;
    const alias = minorAlias(minor.id, a.room.roomId, aliasLocale(minor.nick));
    expect(alias.nick).not.toBe(minor.nick);
    // The guest has no tag yet, so the alias has none either (D431); the minor gets no name for their own seat.
    const bySeat = (x: { seat: number | null }, y: { seat: number | null }) =>
      (x.seat ?? 0) - (y.seat ?? 0);
    const expected = [
      { seat: seatA, userId: adult.id, nick: adult.nick, tag: null },
      { seat: seatB, userId: `seat:${a.room.roomId}:${seatB}`, nick: alias.nick, tag: null },
    ].sort(bySeat);
    const toMinor = [
      { seat: seatA, userId: `seat:${a.room.roomId}:${seatA}`, nick: adult.nick, tag: null },
      { seat: seatB, userId: minor.id, nick: null, tag: null },
    ].sort(bySeat);
    for (const p of [a, b]) {
      const msg = await until(
        () => (last(p, 'players')?.seats.length === 2 ? last(p, 'players') : undefined),
        'players',
      );
      expect(msg.seats).toEqual(p === b ? toMinor : expected);
    }

    const spectator = track(
      await client(null).joinById(a.room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        spectate: true,
        matchId: a.room.roomId,
      }),
    );
    await until(() => last(spectator, 'state'), 'spectator state');
    await new Promise((r) => setTimeout(r, 50));
    expect(spectator.inbox.some((m) => m.type === 'players')).toBe(false);
    for (const p of [a, b, spectator]) await p.room.leave();
  });
});
