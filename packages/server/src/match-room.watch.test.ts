/**
 * Spec §25 З930 on a real server with guest sessions: a friend watches a match live. The friendship rules are a stub
 * here (watch.db.test.ts has the real ones); these tests hold the room to them: off until the host allows it, one
 * refusal for every reason, nothing private to the watcher, and nobody watches a moment longer than they may.
 */
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import {
  MAX_SPECTATORS,
  PROTOCOL_VERSION,
  ServerMessage,
  WATCH_ENDED_CLOSE_CODE,
} from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';
import { watchGateFromEnv, type WatchedSeat } from './watch.ts';

type Msg = ServerMessage;
const PORT = 21_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

let server: Server;
let auth: GameAuth;
/** The stub's answers: viewer id → the friends whose names they may see; absent = may not watch. */
const FRIENDS = new Map<string, Map<string, string>>();
let asked: { viewer: string; seated: readonly WatchedSeat[] }[] = [];
let broken = false;
/** What the stub waits for before it answers. */
let hold: Promise<void> = Promise.resolve();
const open: Room[] = [];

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
beforeEach(() => {
  FRIENDS.clear();
  asked = [];
  broken = false;
  hold = Promise.resolve();
  MatchRoom.watch = {
    access: async (viewer, seated) => {
      asked.push({ viewer, seated });
      await hold;
      if (broken) throw new Error('db down');
      return FRIENDS.get(viewer) ?? null;
    },
  };
});
afterEach(async () => {
  for (const r of open.splice(0)) await r.leave().catch(() => undefined);
  MatchRoom.capacity = null;
  MatchRoom.watchRecheckMs = 30_000;
  MatchRoom.watchEndMs = 2_000;
});
afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.watch = 'open';
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
  closed: number | null;
}
interface Guest {
  readonly token: string;
  readonly id: string;
  readonly nick: string;
}

async function guest(): Promise<Guest> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const json = (await res.json()) as { token: string; user: { id: string; nick: string } };
  return { token: json.token, id: json.user.id, nick: json.user.nick };
}

function client(token: string | null): Client {
  const c = new Client(ENDPOINT);
  if (token !== null) c.auth.token = token;
  return c;
}

/** Keeps every message of the room, whatever its type: one the schema does not know fails the test. */
function track(room: Room): Player {
  const p: Player = { room, inbox: [], closed: null };
  room.onMessage('*', (_type: unknown, m: unknown) => p.inbox.push(ServerMessage.parse(m)));
  room.onLeave((code) => {
    p.closed = code;
  });
  room.reconnection.enabled = false;
  open.push(room);
  return p;
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 500; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}
const quiet = (): Promise<void> => new Promise((r) => setTimeout(r, 80));

function last<T extends Msg['type']>(p: Player, type: T): Extract<Msg, { type: T }> | undefined {
  for (let i = p.inbox.length - 1; i >= 0; i--) {
    const m = p.inbox[i];
    if (m?.type === type) return m as Extract<Msg, { type: T }>;
  }
  return undefined;
}
const watching = (p: Player, want: { allowed: boolean; count: number; mine: boolean }) =>
  until(
    () => {
      const m = last(p, 'watching');
      return m?.allowed === want.allowed && m.count === want.count && m.mine === want.mine
        ? m
        : undefined;
    },
    `watching ${JSON.stringify(want)}`,
  );

interface Table {
  readonly host: Player;
  readonly other: Player;
  readonly hostUser: Guest;
  readonly otherUser: Guest;
  readonly matchId: string;
}

async function lobby(seats = 4): Promise<Table> {
  const [hostUser, otherUser] = [await guest(), await guest()];
  const host = track(
    await client(hostUser.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats }),
  );
  const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
  const other = track(
    await client(otherUser.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  await until(() => last(other, 'lobby'), 'lobby of the other');
  return { host, other, hostUser, otherUser, matchId: host.room.roomId };
}

async function started(allowed = true, seats = 4): Promise<Table> {
  const t = await lobby(seats);
  if (allowed) t.host.room.send('host', { type: 'watch', allowed: true });
  t.host.room.send('host', { type: 'start' });
  for (const p of [t.host, t.other]) await until(() => last(p, 'state'), 'state');
  return t;
}

const watch = (g: Guest | null, matchId: string): Promise<Room> =>
  client(g?.token ?? null).joinById(matchId, {
    protocolVersion: PROTOCOL_VERSION,
    matchId,
    spectate: true,
  });
const refusal = (p: Promise<Room>): Promise<unknown> =>
  p.then(
    (room) => {
      open.push(room);
      return 'came in';
    },
    (e: unknown) => [(e as { code?: unknown }).code, (e as Error).message],
  );
const REFUSED = [403, 'watch unavailable'];

/** The room's clock runs 100 times faster (as ROOM_TIME_SCALE does); returns what puts it back. */
function speedUp(): () => void {
  const [now, scale, t0] = [MatchRoom.now, MatchRoom.timeScale, Date.now()];
  MatchRoom.now = () => t0 + (Date.now() - t0) * 100;
  MatchRoom.timeScale = 0.01;
  return () => {
    MatchRoom.now = now;
    MatchRoom.timeScale = scale;
  };
}

/** A friend of the host. */
async function friendOf(t: Table): Promise<Guest> {
  const g = await guest();
  FRIENDS.set(g.id, new Map([[t.hostUser.id, t.hostUser.nick]]));
  return g;
}

describe('the switch of the server', () => {
  it('unset stays open, `on` needs a database, anything else is closed', () => {
    expect(watchGateFromEnv({}, null)).toBe('open');
    expect(watchGateFromEnv({ WATCH_FRIENDS: '' }, null)).toBe('open');
    expect(watchGateFromEnv({ WATCH_FRIENDS: 'off' }, null)).toBe('closed');
    expect(watchGateFromEnv({ WATCH_FRIENDS: 'yes' }, null)).toBe('closed');
    expect(watchGateFromEnv({ WATCH_FRIENDS: 'on' }, null)).toBe('closed');
  });

  it('closed: nobody watches, nobody can allow it and the table hears nothing about it', async () => {
    MatchRoom.watch = 'closed';
    const t = await started();
    expect(last(t.host, 'rejected')?.code).toBe('INVALID_MESSAGE');
    expect(await refusal(watch(await friendOf(t), t.matchId))).toEqual(REFUSED);
    expect(await refusal(watch(null, t.matchId))).toEqual(REFUSED);
    for (const p of [t.host, t.other])
      expect(p.inbox.some((m) => m.type === 'watching')).toBe(false);
    expect(asked).toEqual([]);
  });
});

describe('the permission', () => {
  it('is off until the host gives it, and only the host can', async () => {
    const t = await lobby();
    await watching(t.host, { allowed: false, count: 0, mine: true });
    await watching(t.other, { allowed: false, count: 0, mine: false });
    t.other.room.send('host', { type: 'watch', allowed: true });
    expect((await until(() => last(t.other, 'rejected'), 'refusal')).code).toBe('NOT_HOST');
    t.host.room.send('host', { type: 'watch', allowed: true });
    await watching(t.other, { allowed: true, count: 0, mine: false });
    // Someone who comes later sees it at once.
    const late = track(
      await client((await guest()).token).join(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        code: last(t.host, 'lobby')?.code,
      }),
    );
    await watching(late, { allowed: true, count: 0, mine: false });
  });

  it('does not pass to the next host of the waiting room', async () => {
    const t = await lobby();
    t.host.room.send('host', { type: 'watch', allowed: true });
    await watching(t.other, { allowed: true, count: 0, mine: false });
    await t.host.room.leave();
    await watching(t.other, { allowed: false, count: 0, mine: true });
  });

  it('nobody watches a waiting room or a match whose host did not allow it', async () => {
    const waiting = await lobby();
    waiting.host.room.send('host', { type: 'watch', allowed: true });
    await watching(waiting.other, { allowed: true, count: 0, mine: false });
    expect(await refusal(watch(await friendOf(waiting), waiting.matchId))).toEqual(REFUSED);
    const t = await started(false);
    const friend = await friendOf(t);
    expect(await refusal(watch(friend, t.matchId))).toEqual(REFUSED);
    expect(asked).toEqual([]);
    // Given during the match, it works; taken back, the friend is out at once.
    t.host.room.send('host', { type: 'watch', allowed: true });
    await watching(t.other, { allowed: true, count: 0, mine: false });
    const w = track(await watch(friend, t.matchId));
    await watching(t.other, { allowed: true, count: 1, mine: false });
    t.host.room.send('host', { type: 'watch', allowed: false });
    expect(await until(() => w.closed ?? undefined, 'close')).toBe(WATCH_ENDED_CLOSE_CODE);
    await watching(t.other, { allowed: false, count: 0, mine: false });
  });

  it('ends when the host leaves the match', async () => {
    const t = await started();
    const w = track(await watch(await friendOf(t), t.matchId));
    await t.host.room.leave();
    expect(await until(() => w.closed ?? undefined, 'close')).toBe(WATCH_ENDED_CLOSE_CODE);
    await watching(t.other, { allowed: false, count: 0, mine: false });
    t.other.room.send('host', { type: 'watch', allowed: true });
    expect((await until(() => last(t.other, 'rejected'), 'refusal')).code).toBe('NOT_HOST');
  });
});

describe('who gets in', () => {
  it('strangers, people without a session and players of the match hear one and the same refusal', async () => {
    const t = await started();
    expect(await refusal(watch(await guest(), t.matchId))).toEqual(REFUSED);
    expect(await refusal(watch(null, t.matchId))).toEqual(REFUSED);
    expect(await refusal(watch(t.otherUser, t.matchId))).toEqual(REFUSED);
    await quiet();
    expect(last(t.host, 'watching')?.count).toBe(0);
    // The rules are asked about everyone at the table.
    expect(asked[0]?.seated.map((s) => s.userId).sort()).toEqual(
      [t.hostUser.id, t.otherUser.id].sort(),
    );
  });

  it('a database that does not answer lets nobody in', async () => {
    const t = await started();
    const friend = await friendOf(t);
    broken = true;
    expect(await refusal(watch(friend, t.matchId))).toEqual([503, 'storage unavailable']);
  });

  it('a permission taken back while the rules are asked lets nobody in', async () => {
    const t = await started();
    const friend = await friendOf(t);
    let answer = (): void => undefined;
    hold = new Promise((r) => {
      answer = r;
    });
    const join = refusal(watch(friend, t.matchId));
    await until(() => (asked.length > 0 ? true : undefined), 'the question');
    t.host.room.send('host', { type: 'watch', allowed: false });
    await watching(t.other, { allowed: false, count: 0, mine: false });
    answer();
    expect(await join).toEqual(REFUSED);
  });

  it(`holds ${MAX_SPECTATORS} watchers, one socket each`, async () => {
    const t = await started();
    const friends = await Promise.all(
      Array.from({ length: MAX_SPECTATORS + 1 }, () => friendOf(t)),
    );
    const in5: Player[] = [];
    for (const f of friends.slice(0, MAX_SPECTATORS)) in5.push(track(await watch(f, t.matchId)));
    await watching(t.host, { allowed: true, count: MAX_SPECTATORS, mine: true });
    const [first, sixth] = [friends[0], friends[MAX_SPECTATORS]];
    if (first === undefined || sixth === undefined) throw new Error('no guests');
    expect(await refusal(watch(sixth, t.matchId))).toEqual(REFUSED);
    // The same person again takes their own place.
    const again = track(await watch(first, t.matchId));
    await until(() => in5[0]?.closed ?? undefined, 'the older socket closed');
    await until(() => last(again, 'state'), 'state');
    await watching(t.host, { allowed: true, count: MAX_SPECTATORS, mine: true });
  });

  it('a busy server takes no watchers, a full one lets them go', async () => {
    MatchRoom.watchRecheckMs = 50;
    const t = await started();
    const friend = await friendOf(t);
    const playing = [...MatchRoom.live].filter((r) => r.phase === 'playing').length;
    MatchRoom.capacity = playing;
    expect(await refusal(watch(friend, t.matchId))).toEqual(REFUSED);
    MatchRoom.capacity = playing * 10;
    const w = track(await watch(friend, t.matchId));
    MatchRoom.capacity = playing;
    expect(await until(() => w.closed ?? undefined, 'close')).toBe(WATCH_ENDED_CLOSE_CODE);
    // The match itself goes on.
    expect(t.host.closed).toBeNull();
  });
});

describe('what a watcher gets', () => {
  it('only what the whole table sees: no ids, no other names, no private messages', async () => {
    const real = speedUp();
    try {
      const t = await started();
      const friend = await friendOf(t);
      const w = track(await watch(friend, t.matchId));
      const seats = (await until(() => last(w, 'watchSeats'), 'seats')).seats;
      expect(seats.map((s) => s.nick).sort()).toEqual([t.hostUser.nick, null].sort());
      expect((await until(() => last(w, 'welcome'), 'welcome')).seat).toBeNull();
      // Everything a player can do about roles and turns happens meanwhile.
      for (const p of [t.host, t.other]) {
        p.room.send('seat', { type: 'a11yTempo' });
        p.room.send('react', { type: 'react', id: 'qp.hi' });
      }
      await until(
        () => (w.inbox.filter((m) => m.type === 'state').length > 3 ? true : undefined),
        'some moves',
      );
      const allowed: readonly Msg['type'][] = [
        'welcome',
        'build',
        'roomSkin',
        'state',
        'events',
        'history',
        'presence',
        'leftSeats',
        'timers',
        'notice',
        'reaction',
        'watchSeats',
      ];
      expect([...new Set(w.inbox.map((m) => m.type))].filter((x) => !allowed.includes(x))).toEqual(
        [],
      );
      const all = JSON.stringify(w.inbox);
      for (const secret of [
        t.hostUser.id,
        t.otherUser.id,
        t.otherUser.nick,
        t.hostUser.token,
        'seatToken',
        '"userId"',
        '"tag"',
        'seat:',
      ])
        expect(all.includes(secret), secret).toBe(false);
      // The seats' own times would tell who plays with the personal ×2 timers.
      for (const m of w.inbox)
        if (m.type === 'timers')
          expect(Object.keys(m).sort()).toEqual(['clockMs', 'deadlines', 'limitMs', 'seq', 'type']);
      expect(last(w, 'timers')?.deadlines).toEqual([]);
      // The table hears how many watch, never who.
      for (const p of [t.host, t.other]) {
        const heard = JSON.stringify(p.inbox);
        expect(heard.includes(friend.id)).toBe(false);
        expect(heard.includes(friend.nick)).toBe(false);
      }
    } finally {
      real();
    }
  }, 30_000);

  it('cannot act, react, vote or command', async () => {
    const t = await started();
    const w = track(await watch(await friendOf(t), t.matchId));
    await until(() => last(w, 'state'), 'state');
    const before = t.other.inbox.length;
    w.room.send('host', { type: 'watch', allowed: false });
    w.room.send('host', { type: 'start' });
    w.room.send('react', { type: 'react', id: 'qp.hi' });
    w.room.send('rematch', { type: 'rematch' });
    w.room.send('seat', { type: 'a11yTempo' });
    w.room.send('action', {
      clientActionId: '00000000-0000-4000-8000-000000000001',
      seatId: 0,
      action: { type: 'FORFEIT' },
    });
    await quiet();
    expect(w.inbox.filter((m) => m.type === 'accepted')).toEqual([]);
    expect(last(t.other, 'watching')).toMatchObject({ allowed: true, count: 1 });
    expect(t.other.inbox.slice(before).some((m) => ['reaction', 'slow'].includes(m.type))).toBe(
      false,
    );
  });
});

describe('watching goes on only while it may', () => {
  it('a change of friends, blocks or status ends it at once; the timer catches the rest', async () => {
    const t = await started();
    const [a, b] = [await friendOf(t), await friendOf(t)];
    const [wa, wb] = [track(await watch(a, t.matchId)), track(await watch(b, t.matchId))];
    await watching(t.host, { allowed: true, count: 2, mine: true });
    FRIENDS.delete(a.id);
    MatchRoom.watchChanged(t.hostUser.id);
    expect(await until(() => wa.closed ?? undefined, 'close')).toBe(WATCH_ENDED_CLOSE_CODE);
    await watching(t.host, { allowed: true, count: 1, mine: true });
    expect(wb.closed).toBeNull();
    // No answer counts as «no».
    broken = true;
    MatchRoom.watchChanged(b.id);
    expect(await until(() => wb.closed ?? undefined, 'close')).toBe(WATCH_ENDED_CLOSE_CODE);
  });

  it('many changes at once are one check under way and one after it', async () => {
    const t = await started();
    const friend = await friendOf(t);
    const w = track(await watch(friend, t.matchId));
    await watching(t.host, { allowed: true, count: 1, mine: true });
    const asks = asked.length;
    for (let i = 0; i < 50; i++) MatchRoom.watchChanged(t.hostUser.id);
    await quiet();
    expect(asked.length - asks).toBeLessThanOrEqual(3);
    expect(w.closed).toBeNull();
    // The last change of a burst counts too.
    for (let i = 0; i < 5; i++) MatchRoom.watchChanged(t.hostUser.id);
    FRIENDS.delete(friend.id);
    MatchRoom.watchChanged(t.hostUser.id);
    expect(await until(() => w.closed ?? undefined, 'close')).toBe(WATCH_ENDED_CLOSE_CODE);
  });

  it('is asked again on a timer', async () => {
    MatchRoom.watchRecheckMs = 50;
    const t = await started();
    const friend = await friendOf(t);
    const w = track(await watch(friend, t.matchId));
    const asks = asked.length;
    await until(() => (asked.length > asks + 2 ? true : undefined), 'the timer');
    expect(w.closed).toBeNull();
    FRIENDS.delete(friend.id);
    expect(await until(() => w.closed ?? undefined, 'close')).toBe(WATCH_ENDED_CLOSE_CODE);
  });

  it('ends a moment after the match, with the final state', async () => {
    const real = speedUp();
    const t = await started(true, 2);
    const friend = await friendOf(t);
    const w = track(await watch(friend, t.matchId));
    for (let i = 0; i < 100 && last(t.host, 'state')?.state.status !== 'finished'; i++) {
      t.other.room.send('action', {
        clientActionId: crypto.randomUUID(),
        seatId: last(t.other, 'welcome')?.seat,
        action: { type: 'FORFEIT' },
      });
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(await until(() => w.closed ?? undefined, 'close')).toBe(WATCH_ENDED_CLOSE_CODE);
    await watching(t.host, { allowed: false, count: 0, mine: false });
    real();
    expect(last(w, 'state')?.state.status).toBe('finished');
    expect(await refusal(watch(friend, t.matchId))).toEqual(REFUSED);
  }, 30_000);
});

it('a friends list learns where the caller may watch, and only then', async () => {
  const t = await started();
  const friend = await friendOf(t);
  const ids = [t.hostUser.id, t.otherUser.id];
  expect([...(await MatchRoom.watchedMatches(friend.id, ids))]).toEqual([
    [t.hostUser.id, t.matchId],
  ]);
  expect((await MatchRoom.watchedMatches((await guest()).id, ids)).size).toBe(0);
  broken = true;
  expect((await MatchRoom.watchedMatches(friend.id, ids)).size).toBe(0);
  broken = false;
  t.host.room.send('host', { type: 'watch', allowed: false });
  await watching(t.other, { allowed: false, count: 0, mine: false });
  expect((await MatchRoom.watchedMatches(friend.id, ids)).size).toBe(0);
});
