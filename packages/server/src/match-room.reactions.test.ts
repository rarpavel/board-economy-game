/**
 * #101 «Швидкі фрази» on a real server: a reaction reaches members and spectators, one per member per 2 s, a
 * surrendered member can still send, an external spectator cannot, and nothing reaches the journal.
 */
import { randomUUID } from 'node:crypto';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, REACTION_INTERVAL_MS, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import type { Match } from './match.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 34_000 + (process.pid % 1000);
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
  'hint',
  'reaction',
];

let server: Server;
let auth: GameAuth;
let offset = 0;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.reconnectWindowSec = 1;
  MatchRoom.botDelayMs = 10;
  MatchRoom.now = () => Date.now() + offset;
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.botDelayMs = BOT_DELAY_MS;
  MatchRoom.now = () => Date.now();
  await server.gracefullyShutdown(false);
});

interface Player {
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

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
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

const of = <T extends Msg['type']>(p: Player, type: T) =>
  p.inbox.filter((m): m is Extract<Msg, { type: T }> => m.type === type);

function last<T extends Msg['type']>(p: Player, type: T): Extract<Msg, { type: T }> | undefined {
  return of(p, type).at(-1);
}

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 150));

/** Three guests in a 3-seat room, every one past the role pick. */
async function startedMatch(): Promise<{ players: Player[]; seats: number[] }> {
  const tokens = await Promise.all([guest(), guest(), guest()]);
  const [first, ...rest] = tokens as [string, ...string[]];
  const host = track(
    await client(first).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
  );
  const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
  const players = [host];
  for (const t of rest)
    players.push(
      track(await client(t).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code })),
    );
  await until(() => (last(host, 'lobby')?.members.length === 3 ? true : undefined), 'everyone');
  host.room.send('host', { type: 'start' });
  const seats: number[] = [];
  for (const p of players) {
    const seat = (await until(() => last(p, 'welcome'), 'welcome')).seat;
    if (seat === null) throw new Error('no seat');
    seats.push(seat);
    const role = (await until(() => last(p, 'state'), 'state')).state.rolePick?.offers[seat]?.[0];
    p.room.send('action', {
      clientActionId: randomUUID(),
      seatId: seat,
      action: { type: 'PICK_ROLE', role },
    });
  }
  await until(
    () => (players.every((p) => last(p, 'state')?.state.status === 'playing') ? true : undefined),
    'playing',
  );
  return { players, seats };
}

describe('quick phrases and emoji (#101)', () => {
  it('members and spectators get it; 1 per 2 s; surrendered member yes, spectator no; not journaled', async () => {
    const { players, seats } = await startedMatch();
    const [a, b, c] = players as [Player, Player, Player];
    const [seatA, , seatC] = seats as [number, number, number];
    const roomId = a.room.roomId;
    const v = track(
      await new Client(ENDPOINT).joinById(roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: roomId,
        spectate: true,
      }),
    );
    await until(() => last(v, 'welcome'), 'spectator welcome');
    const inner = matchMaker.getLocalRoomById(roomId) as unknown as { match: Match };
    const journal = inner.match.journal.length;

    a.room.send('react', { type: 'react', id: 'qp.gg' });
    for (const p of [a, b, c, v]) {
      const r = await until(() => last(p, 'reaction'), 'reaction');
      expect(r).toEqual({ type: 'reaction', seat: seatA, id: 'qp.gg', at: expect.any(Number) });
    }

    // Within 2 s: dropped with no answer.
    a.room.send('react', { type: 'react', id: 'em.party' });
    await settle();
    expect(of(b, 'reaction')).toHaveLength(1);
    expect(of(a, 'rejected')).toHaveLength(0);

    // After 2 s: accepted again.
    offset += REACTION_INTERVAL_MS;
    a.room.send('react', { type: 'react', id: 'em.party' });
    await until(() => (of(b, 'reaction').length === 2 ? true : undefined), 'second reaction');
    expect(last(v, 'reaction')?.id).toBe('em.party');

    // Only listed ids, no text.
    a.room.send('react', { type: 'react', id: 'qp.hi', text: 'hi' });
    expect((await until(() => last(a, 'rejected'), 'invalid')).code).toBe('INVALID_MESSAGE');

    // The external spectator cannot send.
    v.room.send('react', { type: 'react', id: 'qp.hi' });
    expect((await until(() => last(v, 'rejected'), 'spectator')).code).toBe('NOT_YOUR_SEAT');

    // A member out of the match (surrendered, spectating per §10) still can.
    for (let i = 0; i < 100; i++) {
      c.room.send('action', {
        clientActionId: randomUUID(),
        seatId: seatC,
        action: { type: 'FORFEIT' },
      });
      await new Promise((r) => setTimeout(r, 20));
      if (last(c, 'state')?.state.seats.find((s) => s.seat === seatC)?.status !== 'active') break;
    }
    expect(last(c, 'state')?.state.seats.find((s) => s.seat === seatC)?.status).not.toBe('active');
    c.room.send('react', { type: 'react', id: 'qp.luck' });
    const r = await until(
      () => of(a, 'reaction').find((m) => m.seat === seatC),
      'surrendered reaction',
    );
    expect(r.id).toBe('qp.luck');

    // Reactions are not game actions: since the first one, people journaled only C's FORFEIT (system steps may run).
    await settle();
    const people = inner.match.journal.slice(journal).filter((e) => e.actor !== 'system');
    expect(people.length).toBeGreaterThan(0);
    for (const e of people)
      expect({ actor: e.actor, type: e.action.type }).toEqual({ actor: seatC, type: 'FORFEIT' });
    for (const p of [a, b, c, v]) await p.room.leave();
  });
});
