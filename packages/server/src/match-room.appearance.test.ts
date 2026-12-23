/**
 * #112 decision 5 on a real server with guest sessions: `lobbyAppearance` gives the waiting-room members what each
 * member wears by slot; `appearance` gives every viewer (spectators too) what each human seat wears. The wardrobe is a
 * stub here (the DB part, appearanceOf, has its own tests); a failing wardrobe lets the player in without one.
 */
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { type Appearance, PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { APPEARANCE_SLOTS, COSMETICS } from '@rollisle/skins';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 18_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'presence', 'notice'];

let server: Server;
let auth: GameAuth;
const WARDROBE = new Map<string, Appearance | 'broken'>();
beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  server = createGameServer({ auth });
  MatchRoom.appearance = async (userId) => {
    const worn = WARDROBE.get(userId);
    if (worn === 'broken') throw new Error('db down');
    return worn ?? {};
  };
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.appearance = null;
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
  for (const t of [...TYPES, 'lobbyAppearance', 'appearance'])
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

describe('appearance (#112 decision 5)', () => {
  it('every wearable catalogue item fits its slot of the protocol', () => {
    for (const item of COSMETICS) {
      const slot = APPEARANCE_SLOTS.find((s) => s === item.class);
      if (slot === undefined) continue;
      expect(
        ServerMessage.safeParse({
          type: 'appearance',
          seats: [{ seat: 0, appearance: { [slot]: item.id } }],
        }).success,
      ).toBe(true);
    }
  });

  it('members see each other by slot in the waiting room; everyone sees the seats in the match', async () => {
    const a = await guest();
    const b = await guest();
    const c = await guest();
    WARDROBE.set(a.id, { frame: 'frame.first-shore', title: 'title.housewarming' });
    WARDROBE.set(b.id, { title: 'title.good-deal', pawnColor: 'pawnColor.mint' });
    WARDROBE.set(c.id, 'broken');
    const pa = track(
      await client(a.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 4 }),
    );
    const code = (await until(() => last(pa, 'lobby'), 'lobby')).code;
    const first = await until(() => last(pa, 'lobbyAppearance'), 'own appearance');
    expect(first.members).toEqual([{ slot: 0, appearance: WARDROBE.get(a.id) }]);

    const pb = track(
      await client(b.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    // The broken wardrobe does not keep the player out; that member is just absent from the list.
    const pc = track(
      await client(c.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(pa, 'lobby')?.members.length === 3 ? true : undefined), 'all in');
    const slotB = (await until(() => last(pb, 'lobby'), 'lobby B')).you;
    const lobbyLooks = [
      { slot: 0, appearance: WARDROBE.get(a.id) },
      { slot: slotB, appearance: WARDROBE.get(b.id) },
    ];
    for (const p of [pa, pb, pc]) {
      const msg = await until(
        () =>
          last(p, 'lobbyAppearance')?.members.length === 2 ? last(p, 'lobbyAppearance') : undefined,
        'lobby appearance',
      );
      expect(msg.members).toEqual(lobbyLooks);
    }
    expect(pa.inbox.some((m) => m.type === 'appearance')).toBe(false); // nothing by seat before the start

    pa.room.send('host', { type: 'start' });
    const seatA = (await until(() => last(pa, 'welcome'), 'welcome A')).seat;
    const seatB = (await until(() => last(pb, 'welcome'), 'welcome B')).seat;
    const seatLooks = [
      { seat: seatA, appearance: WARDROBE.get(a.id) },
      { seat: seatB, appearance: WARDROBE.get(b.id) },
    ].sort((x, y) => (x.seat ?? 0) - (y.seat ?? 0));
    for (const p of [pa, pb, pc]) {
      const msg = await until(() => last(p, 'appearance'), 'seat appearance');
      expect(msg.seats).toEqual(seatLooks);
    }

    const spectator = track(
      await client(null).joinById(pa.room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        spectate: true,
        matchId: pa.room.roomId,
      }),
    );
    expect(
      (await until(() => last(spectator, 'appearance'), 'spectator appearance')).seats,
    ).toEqual(seatLooks);
    expect(spectator.inbox.some((m) => m.type === 'lobbyAppearance')).toBe(false);
    for (const p of [pa, pb, pc, spectator]) await p.room.leave();
  });
});
