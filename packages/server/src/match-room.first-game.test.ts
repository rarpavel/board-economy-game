/** #95 «Перша гра»: the preset fixes the room, gives the Builder through the journal, and is one per account. */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FirstGameStore } from './accounts/first-game.ts';
import { createAuth, type GameAuth } from './auth/auth.ts';
import type { RoomHints } from './ledger/room-hints.ts';
import { MatchRoom } from './match-room.ts';
import { replay, type Match } from './match.ts';
import type { RoomBots } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';
import type { MatchSetup } from './deal.ts';

const PORT = 31_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'timers',
  'events',
  'accepted',
  'rejected',
  'hint',
  'presence',
  'notice',
];

class FakeFirstGames implements FirstGameStore {
  readonly used = new Set<string>();
  readonly claims: string[] = [];
  claim(userId: string): Promise<boolean> {
    this.claims.push(userId);
    const fresh = !this.used.has(userId);
    this.used.add(userId);
    return Promise.resolve(fresh);
  }
}

let server: Server;
let auth: GameAuth;
const store = new FakeFirstGames();

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.firstGame = store;
  MatchRoom.botDelayMs = 60_000;
  server = createGameServer({ auth });
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.firstGame = null;
  MatchRoom.botDelayMs = 2000;
  await server.gracefullyShutdown(false);
});

async function guest(): Promise<{ token: string; id: string }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { token: body.token, id: body.user.id };
}

function client(token: string): Client {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  return c;
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function track(room: Room): ServerMessage[] {
  const inbox: ServerMessage[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return inbox;
}

const preset = {
  protocolVersion: PROTOCOL_VERSION,
  seats: 2,
  limitMin: 60,
  hints: false,
  preset: 'firstGame',
};

interface Inner {
  match: Match;
  setup: MatchSetup;
  hints: RoomHints;
  bots: RoomBots;
  code: string | null;
}

describe('«Перша гра» preset (#95)', () => {
  it('starts on join: 4 seats, 3 easy bots, 20 min, no human timers, Builder picked by the room, hints mandatory', async () => {
    const g = await guest();
    const room = await client(g.token).create(MATCH_ROOM, preset);
    const inbox = track(room);
    const welcome = await until(
      () =>
        inbox.find((m): m is Extract<ServerMessage, { type: 'welcome' }> => m.type === 'welcome'),
      'welcome',
    );
    const seat = welcome.seat;
    if (seat === null) throw new Error('no seat');
    const inner = matchMaker.getLocalRoomById(room.roomId) as unknown as Inner;
    const s = inner.match.state;
    expect(s.seats).toHaveLength(4);
    expect(s.config.limitMin).toBe(20);
    expect(inner.setup.timing.noTimers).toBe(true);
    // Learning values whatever the history (D143): the role pick has the learning time.
    expect(inner.setup.settings.matchLimitMin).toBe(20);
    expect(inner.code).toBeNull();
    expect((inner.hints as unknown as { mandatory: boolean }).mandatory).toBe(true);
    const bots = (inner.bots as unknown as { bots: Map<number, { level: string }> }).bots;
    expect([...bots.values()].map((b) => b.level)).toEqual(['easy', 'easy', 'easy']);
    // The Builder offer and the room's own pick, journaled like any action.
    const offers = inner.match.journal.find((e) => e.action.type === 'SYS_ROLE_OFFERS')?.action;
    if (offers?.type !== 'SYS_ROLE_OFFERS') throw new Error('no offers');
    for (const [k, pair] of Object.entries(offers.offers)) {
      if (Number(k) === seat) expect(pair?.[0]).toBe('builder');
      else expect(pair).not.toContain('builder');
    }
    expect(
      inner.match.journal.some(
        (e) => e.actor === seat && e.action.type === 'PICK_ROLE' && e.action.role === 'builder',
      ),
    ).toBe(true);
    expect(replay(inner.match.journal)).toEqual(inner.match.state);
    await until(() => (store.claims.includes(g.id) ? true : undefined), 'claim');
    await room.leave();
  });

  it('one per account: a second preset create is refused', async () => {
    const g = await guest();
    store.used.add(g.id);
    const code = await client(g.token)
      .create(MATCH_ROOM, preset)
      .then(
        () => 'joined',
        (e: unknown) => (e as { code: number }).code,
      );
    expect(code).toBe(400);
  });
});
