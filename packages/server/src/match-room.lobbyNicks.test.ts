/**
 * Round-3 audit u4 M3 on a real server with guest sessions: `lobbyNicks` names the waiting-room members by lobby slot
 * (a 13–17 member by the alias of this room, D191, D431) for every member.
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
  for (const t of [...TYPES, 'lobbyNicks'])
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

describe('lobbyNicks', () => {
  it('every member gets each member’s nick by slot; a minor’s is an ordinary alias', async () => {
    const adult = await guest();
    const minor = await guest({ minorUntil: `${new Date().getUTCFullYear() + 3}-07-01` });
    const a = track(
      await client(adult.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
    );
    const own = await until(() => last(a, 'lobbyNicks'), 'own nick');
    expect(own.members).toEqual([{ slot: 0, nick: adult.nick }]);
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = track(
      await client(minor.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    const alias = minorAlias(minor.id, a.room.roomId, aliasLocale(minor.nick)).nick;
    expect(alias).not.toBe(minor.nick);
    expect(alias).toMatch(/^\S.* \d{4}$/);
    const expected = [
      { slot: 0, nick: adult.nick },
      { slot: 1, nick: alias },
    ];
    // The minor is not shown their own alias: the client names their own seat (ownNick).
    const toMinor = [
      { slot: 0, nick: adult.nick },
      { slot: 1, nick: null },
    ];
    for (const p of [a, b]) {
      const msg = await until(
        () => (last(p, 'lobbyNicks')?.members.length === 2 ? last(p, 'lobbyNicks') : undefined),
        'both nicks',
      );
      expect(msg.members).toEqual(p === b ? toMinor : expected);
    }
    for (const p of [a, b]) await p.room.leave();
  });
});
