/**
 * Scenario audit r4 group 5 H-1 (spec §25 З174, D438) on a real server with guest sessions: a 13–17 player is told the
 * alias the others see (`selfAlias`), and a rematch of the same people keeps that alias.
 */
import { randomUUID } from 'node:crypto';
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { aliasLocale, minorAlias } from './accounts/minor-alias.ts';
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

const minorBody = (): object => ({ minorUntil: `${new Date().getUTCFullYear() + 3}-07-01` });

/** The nick `p`'s `players` gives `other`, found by the seat (others' user ids are not sent, D771). */
function seenBy(p: Player, other: Player): string | null | undefined {
  const seat = last(other, 'welcome')?.seat;
  return last(p, 'players')?.seats.find((s) => s.seat === seat)?.nick;
}

describe('selfAlias (D438)', () => {
  it('the 13–17 member is told the alias the others see; an adult is told nothing', async () => {
    const adult = await guest();
    const minor = await guest(minorBody());
    const a = track(
      adult.token,
      await client(adult.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
    );
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = track(
      minor.token,
      await client(minor.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    const others = await until(
      () => last(a, 'lobbyNicks')?.members.find((m) => m.slot === 1)?.nick ?? undefined,
      'the alias the host sees',
    );
    expect(others).toBe(minorAlias(minor.id, a.room.roomId, aliasLocale(minor.nick)).nick);
    expect((await until(() => last(b, 'selfAlias'), 'selfAlias')).nick).toBe(others);
    expect(last(a, 'selfAlias')).toBeUndefined();
    for (const p of [a, b]) await p.room.leave();
  });

  it('a rematch of the same people keeps the alias', async () => {
    MatchRoom.resultsWindowMs = 5_000;
    MatchRoom.rematchWindowMs = 3_000;
    const adult = await guest();
    const minor = await guest(minorBody());
    const a = track(
      adult.token,
      await client(adult.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
    );
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = track(
      minor.token,
      await client(minor.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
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
    const alias = await until(() => seenBy(a, b) ?? undefined, 'alias in the match');
    expect(alias).not.toBe(minor.nick);

    const [, minorSeat] = seats as [number, number];
    for (let i = 0; i < 200 && last(a, 'state')?.state.status !== 'finished'; i++) {
      act(b, minorSeat, { type: 'FORFEIT' });
      await new Promise((r) => setTimeout(r, 20));
    }
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    a.room.send('rematch', { type: 'rematch' });
    b.room.send('rematch', { type: 'rematch' });
    const next = (await until(() => last(a, 'rematchRoom'), 'rematchRoom')).roomId;
    const join = (p: Player): Promise<Player> =>
      client(p.token)
        .joinById(next, { protocolVersion: PROTOCOL_VERSION, matchId: next })
        .then((r) => track(p.token, r));
    const [a2, b2] = await Promise.all([join(a), join(b)]);
    expect(await until(() => seenBy(a2, b2) ?? undefined, 'alias in the rematch')).toBe(alias);
    for (const p of [a, b, a2, b2]) await p.room.leave();
  });
});
