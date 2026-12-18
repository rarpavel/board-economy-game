/**
 * #100 in a live room with guest sessions: game_start for every person (host, via code), rematch when the vote
 * closes, and invite_first_roll for a «Покликати друга» friend's first roll. The analytics sink is a recorder.
 */
import { randomUUID } from 'node:crypto';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { EVENT_PROPS, PROTOCOL_VERSION, ServerMessage, type EventName } from '@rollisle/protocol';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RoomAnalytics } from './analytics/room-events.ts';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import type { EventBatch } from './outbound.ts';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS } from './rematch.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 38_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'presence', 'notice'];
const TYPES_ALL = [...TYPES, 'accepted', 'rejected', 'rematch', 'rematchRoom', 'playOnOffer'];

let tracked: { userId: string; name: EventName; props: unknown }[] = [];
let firstRolls: { userId: string; inviteId: string }[] = [];
const recorder: RoomAnalytics = {
  track: (userId, name, props) => {
    tracked.push({ userId, name, props });
    return Promise.resolve();
  },
  inviteFirstRoll: (userId, inviteId) => {
    firstRolls.push({ userId, inviteId });
  },
};
const invites = new Map<string, { matchId: string; seat: number }>();

let server: Server;
let auth: GameAuth;
beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.analytics = recorder;
  MatchRoom.reconnectWindowSec = 1;
  MatchRoom.botDelayMs = 10;
  MatchRoom.invites = {
    claim: async (id, matchId) => {
      const i = invites.get(id);
      if (i === undefined || i.matchId !== matchId) return null;
      invites.delete(id);
      return i.seat;
    },
  };
  server = createGameServer({ auth });
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.analytics = null;
  MatchRoom.invites = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.botDelayMs = BOT_DELAY_MS;
  MatchRoom.resultsWindowMs = RESULTS_WINDOW_MS;
  MatchRoom.rematchWindowMs = REMATCH_WINDOW_MS;
  await server.gracefullyShutdown(false);
});
beforeEach(() => {
  tracked = [];
  firstRolls = [];
});

interface Player {
  readonly id: string;
  readonly room: Room;
  readonly inbox: Msg[];
}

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

function track(id: string, room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES_ALL) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { id, room, inbox };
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

function act(p: Player, seat: number, action: unknown): void {
  p.room.send('action', { clientActionId: randomUUID(), seatId: seat, action });
}

/** A started match of two guests (the second came by the room code) in a room of `seats`. */
async function twoGuests(seats: number): Promise<{ a: Player; b: Player; seats: number[] }> {
  const ga = await guest();
  const gb = await guest();
  const a = track(
    ga.id,
    await client(ga.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats }),
  );
  const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
  const b = track(
    gb.id,
    await client(gb.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'both in');
  a.room.send('host', { type: 'start' });
  const mine: number[] = [];
  for (const p of [a, b]) {
    const seat = (await until(() => last(p, 'welcome'), 'welcome')).seat;
    if (seat === null) throw new Error('no seat');
    mine.push(seat);
  }
  return { a, b, seats: mine };
}

describe('room analytics (#100)', () => {
  it('game_start for each person: host and code joiner, valid props, one match id', async () => {
    const { a, b } = await twoGuests(3);
    const starts = await until(
      () => (tracked.filter((t) => t.name === 'game_start').length === 2 ? tracked : undefined),
      'two game_start',
    );
    const by = new Map(starts.map((t) => [t.userId, EVENT_PROPS.game_start.parse(t.props)]));
    expect(by.get(a.id)).toMatchObject({
      match_id: a.room.roomId,
      mode: 'room',
      humans: 2,
      bots: 1,
      skin_id: 'skin.ua',
      is_host: true,
      via_invite: false,
    });
    expect(by.get(b.id)).toMatchObject({
      match_id: a.room.roomId,
      is_host: false,
      via_invite: true,
    });
    await a.room.leave();
    await b.room.leave();
  });

  it('rematch: one event per person when the vote closes, with the count and whether it started', async () => {
    MatchRoom.resultsWindowMs = 5_000;
    MatchRoom.rematchWindowMs = 3_000;
    const { a, b, seats } = await twoGuests(2);
    for (const [p, seat] of [
      [a, seats[0]],
      [b, seats[1]],
    ] as const) {
      const st = await until(() => last(p, 'state'), 'state');
      act(p, seat ?? 0, {
        type: 'PICK_ROLE',
        role: st.state.rolePick?.offers[(seat ?? 0) as 0]?.[0],
      });
    }
    await until(
      () => ([a, b].every((p) => last(p, 'state')?.state.status === 'playing') ? true : undefined),
      'playing',
    );
    for (let i = 0; i < 200 && last(a, 'state')?.state.status !== 'finished'; i++) {
      act(b, seats[1] ?? 1, { type: 'FORFEIT' });
      await new Promise((r) => setTimeout(r, 20));
    }
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    a.room.send('rematch', { type: 'rematch' });
    b.room.send('rematch', { type: 'rematch' });
    const rematches = await until(
      () => (tracked.filter((t) => t.name === 'rematch').length === 2 ? tracked : undefined),
      'two rematch events',
    );
    for (const r of rematches.filter((t) => t.name === 'rematch'))
      expect(EVENT_PROPS.rematch.parse(r.props)).toEqual({
        match_id: a.room.roomId,
        ready: 2,
        of: 2,
        started: true,
      });
    expect(new Set(rematches.filter((t) => t.name === 'rematch').map((t) => t.userId))).toEqual(
      new Set([a.id, b.id]),
    );
    await a.room.leave();
    await b.room.leave();
  });

  it('invite_first_roll: the called friend’s first roll only, once', async () => {
    const ga = await guest();
    const host = track(
      ga.id,
      await client(ga.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
    );
    await until(() => last(host, 'lobby'), 'lobby');
    host.room.send('host', { type: 'start' });
    const presence = await until(() => last(host, 'presence'), 'presence');
    const seat = presence.seats.find((x) => x.control === 'bot')?.seat;
    if (seat === undefined) throw new Error('no bot seat');
    const room = matchMaker.getLocalRoomById(host.room.roomId) as unknown as MatchRoom;
    invites.set('Friend0100', { matchId: room.roomId, seat });
    const gf = await guest();
    const friend = track(
      gf.id,
      await client(gf.token).joinById(room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: room.roomId,
        invite: 'Friend0100',
      }),
    );
    await until(() => last(friend, 'welcome'), 'welcome');

    const report = (r: MatchRoom, batches: EventBatch[]): void =>
      (r as unknown as { reportFirstRolls(b: EventBatch[]): void }).reportFirstRolls(batches);
    const rolled = (s: number): EventBatch[] => [
      { seq: 1, events: [{ type: 'DICE_ROLLED', payload: { seat: s as 0, dice: [1, 2] } }] },
    ];
    report(room, rolled((seat + 1) % 3)); // someone else's roll
    expect(firstRolls).toEqual([]);
    report(room, rolled(seat));
    report(room, rolled(seat));
    expect(firstRolls).toEqual([{ userId: gf.id, inviteId: 'Friend0100' }]);
    await friend.room.leave();
    await host.room.leave();
  });
});
