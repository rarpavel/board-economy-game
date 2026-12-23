/**
 * #117 decision 5, #119 decision 6 (D76, D208): the host gives the room a board skin. One they own goes to everyone
 * in `roomSkin`; one they do not own only with a trial token while alone. A new host, or a second person in a trial
 * room, takes the room back to the default skin. The match and a rejoin get the skin after `welcome`.
 */
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { ROOM_SKIN } from './invites/invites.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';
import { catalogueOf, SHOP_ITEMS } from './shop/catalogue.ts';
import { roomSkins, type RoomSkinCheck } from './shop/room-skins.ts';

type Msg = ServerMessage;
const PORT = 22_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'roomSkin', 'rejected'];
const PAID = 'skin.paid';
const TOKEN = 'trial-token-0123456789';

let server: Server;
let auth: GameAuth;
/** Users who own `skin.paid`; trial tokens not used yet. */
const owners = new Set<string>();
const tokens = new Set<string>();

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
  const base = roomSkins(null, catalogueOf(SHOP_ITEMS));
  MatchRoom.skins = {
    async check(userId, skin, trial, now): Promise<RoomSkinCheck> {
      if (skin !== PAID) return base.check(userId, skin, trial, now);
      if (userId !== null && owners.has(userId)) return 'owned';
      if (trial !== undefined && tokens.delete(trial)) return 'trial';
      return 'refused';
    },
  };
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.botDelayMs = BOT_DELAY_MS;
  MatchRoom.skins = roomSkins(null, catalogueOf(SHOP_ITEMS));
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
}

async function guestUser(): Promise<{ token: string; id: string }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { token: body.token, id: body.user.id };
}

function client(token: string): Client {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  return c;
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { room, inbox };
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

const skinOf = (p: Player): string | undefined => last(p, 'roomSkin')?.skin;

async function skinIs(p: Player, skin: string): Promise<void> {
  await until(() => (skinOf(p) === skin ? true : undefined), `roomSkin ${skin}`);
}

/** Sends a host command and waits for its rejection. */
async function refused(p: Player, cmd: unknown, code: string): Promise<void> {
  const before = p.inbox.filter((m) => m.type === 'rejected').length;
  p.room.send('host', cmd);
  await until(
    () => (p.inbox.filter((m) => m.type === 'rejected').length > before ? true : undefined),
    `rejected ${code}`,
  );
  expect(last(p, 'rejected')?.code).toBe(code);
}

async function host(seats = 3): Promise<{ p: Player; id: string; token: string }> {
  const u = await guestUser();
  const p = track(
    await client(u.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats }),
  );
  await until(() => last(p, 'lobby'), 'lobby');
  return { p, id: u.id, token: u.token };
}

async function joinCode(p: Player): Promise<{ p: Player; id: string }> {
  const code = (await until(() => last(p, 'lobby'), 'lobby')).code;
  const u = await guestUser();
  const q = track(
    await client(u.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  await until(() => last(q, 'lobby'), 'member lobby');
  return { p: q, id: u.id };
}

describe('room skin (#117 decision 5, #119 decision 6)', () => {
  it('starts on the default skin and sends it on join', async () => {
    const h = await host();
    await skinIs(h.p, ROOM_SKIN);
    const m = await joinCode(h.p);
    await skinIs(m.p, ROOM_SKIN);
    await h.p.room.leave();
    await m.p.room.leave();
  });

  it('the host picks a base skin for everyone; a member cannot; unknown or not owned is refused', async () => {
    const h = await host();
    const m = await joinCode(h.p);
    h.p.room.send('host', { type: 'skin', skin: 'skin.island' });
    await skinIs(h.p, 'skin.island');
    await skinIs(m.p, 'skin.island');
    await refused(m.p, { type: 'skin', skin: 'skin.ua' }, 'NOT_HOST');
    await refused(h.p, { type: 'skin', skin: 'skin.nope' }, 'INVALID_MESSAGE');
    await refused(h.p, { type: 'skin', skin: PAID }, 'INVALID_MESSAGE');
    expect(skinOf(m.p)).toBe('skin.island');
    await h.p.room.leave();
    await m.p.room.leave();
  });

  it('an owned paid skin stays while the host stays; a new host gets the default', async () => {
    const h = await host();
    owners.add(h.id);
    const m = await joinCode(h.p);
    h.p.room.send('host', { type: 'skin', skin: PAID });
    await skinIs(m.p, PAID);
    await h.p.room.leave();
    await skinIs(m.p, ROOM_SKIN);
    await m.p.room.leave();
  });

  it('a trial skin only alone, and a second person takes it back', async () => {
    const h = await host();
    tokens.add(TOKEN);
    const m = await joinCode(h.p);
    await refused(h.p, { type: 'skin', skin: PAID, trial: TOKEN }, 'INVALID_MESSAGE');
    // Refused before the check: the token is not spent.
    expect(tokens.has(TOKEN)).toBe(true);
    await m.p.room.leave();
    await until(() => (last(h.p, 'lobby')?.members.length === 1 ? true : undefined), 'alone');
    h.p.room.send('host', { type: 'skin', skin: PAID, trial: TOKEN });
    await skinIs(h.p, PAID);
    expect(tokens.has(TOKEN)).toBe(false);
    const n = await joinCode(h.p);
    await skinIs(h.p, ROOM_SKIN);
    await skinIs(n.p, ROOM_SKIN);
    await h.p.room.leave();
    await n.p.room.leave();
  });

  it('the match plays the skin: roomSkin follows welcome; no change after the start', async () => {
    const h = await host(2);
    h.p.room.send('host', { type: 'skin', skin: 'skin.island' });
    await skinIs(h.p, 'skin.island');
    h.p.room.send('host', { type: 'start' });
    await until(() => last(h.p, 'welcome'), 'welcome');
    const types = h.p.inbox.map((m) => m.type);
    const welcome = types.lastIndexOf('welcome');
    expect(types.indexOf('roomSkin', welcome)).toBeGreaterThan(welcome);
    expect(skinOf(h.p)).toBe('skin.island');
    await refused(h.p, { type: 'skin', skin: 'skin.ua' }, 'WRONG_PHASE');
    await h.p.room.leave();
  });
});
