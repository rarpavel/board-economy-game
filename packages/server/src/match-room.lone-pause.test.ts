/**
 * Scenario audit r6 group 3 C-1, M-1 (spec §25 З401, D661, refines D157): in a room with people, the one person left
 * at the table when the others are away for good gets the solo rules. Its drop pauses the match up to 30 min instead
 * of ending it after 2 min; someone back at the table ends the pause; leaving on purpose or a surrender holds nothing.
 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';
import { DISCONNECT_BUDGET_MS } from './substitutes.ts';

/** A port the OS has just given out (tech-lead audit r1 M1). */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

type Msg = ServerMessage;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'presence', 'timers', 'notice', 'accepted'];
const MIN = 60_000;

let server: Server;
let ENDPOINT = '';
/** Invite id → { match, seat }; a claim uses it up (the invite store faked, as in match-room.call-friend.test.ts). */
const invites = new Map<string, { matchId: string; seat: number }>();

beforeAll(async () => {
  MatchRoom.invites = {
    claim: async (id, matchId) => {
      const i = invites.get(id);
      if (i === undefined || i.matchId !== matchId) return null;
      invites.delete(id);
      return i.seat;
    },
  };
  const port = await freePort();
  ENDPOINT = `http://127.0.0.1:${port}`;
  server = createGameServer();
  await server.listen(port);
});
afterAll(async () => {
  MatchRoom.invites = null;
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { room, inbox };
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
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

function notices(p: Player, kind: string): number {
  return p.inbox.filter((m) => m.type === 'notice' && m.notice.kind === kind).length;
}

/** Room time moved ahead by a growing offset: match timers and the Colyseus clock that wakes them. */
let offset = 0;
let restoreClock: (() => void) | null = null;
function shift(roomId: string, ms: number): void {
  const room = matchMaker.getLocalRoomById(roomId);
  if (room === undefined) throw new Error('room not in this process');
  const clock = room.clock as unknown as { now: () => number };
  if (restoreClock === null) {
    const clockNow = clock.now;
    clock.now = () => clockNow() + offset;
    restoreClock = () => {
      clock.now = clockNow;
    };
  }
  offset += ms;
  MatchRoom.now = () => Date.now() + offset;
}
afterEach(() => {
  restoreClock?.();
  restoreClock = null;
  offset = 0;
  MatchRoom.now = () => Date.now();
});

interface Internals {
  match: { state: { status: string }; journal: { action: { type: string } }[] } | null;
  lonePause: { paused: boolean } | null;
  solo: unknown;
  timers: { standingStill: boolean } | null;
  seatPresence: { loneHuman(): number | null; connected(seat: number): boolean } | null;
}
const internals = (id: string): Internals =>
  matchMaker.getLocalRoomById(id) as unknown as Internals;

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 200));

interface Table {
  readonly a: Player;
  readonly b: Player;
  readonly seatA: number;
  readonly seatB: number;
  readonly tokenA: string;
  readonly tokenB: string;
  readonly matchId: string;
}

async function startTwoHumans(): Promise<Table> {
  const a = track(
    await new Client(ENDPOINT).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
  );
  const joinedA = await until(() => last(a, 'joined'), 'joined A');
  const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
  const b = track(
    await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  const joinedB = await until(() => last(b, 'joined'), 'joined B');
  await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
  a.room.send('host', { type: 'start' });
  const wa = await until(() => last(a, 'welcome'), 'welcome A');
  const wb = await until(() => last(b, 'welcome'), 'welcome B');
  if (wa.seat === null || wb.seat === null) throw new Error('no seat');
  await until(() => last(a, 'presence'), 'presence');
  return {
    a,
    b,
    seatA: wa.seat,
    seatB: wb.seat,
    tokenA: joinedA.seatToken,
    tokenB: joinedB.seatToken,
    matchId: joinedA.matchId,
  };
}

async function rejoin(matchId: string, seatToken: string): Promise<Player> {
  const p = track(
    await new Client(ENDPOINT).joinById(matchId, {
      protocolVersion: PROTOCOL_VERSION,
      matchId,
      seatToken,
    }),
  );
  await until(() => last(p, 'welcome'), 'welcome after rejoin');
  return p;
}

/** B closes the tab and stays away while A plays on: B's budget runs out (B is away for good). */
async function friendGone(t: Table): Promise<void> {
  await t.b.room.leave(false);
  const seatB = (): { connected: boolean; control: string } | undefined =>
    last(t.a, 'presence')?.seats.find((s) => s.seat === t.seatB);
  await until(() => (seatB()?.connected === false ? true : undefined), 'B disconnected');
  shift(t.matchId, DISCONNECT_BUDGET_MS + 1_000);
  await settle();
  expect(seatB()?.control).toBe('substitute');
  expect(internals(t.matchId).seatPresence?.loneHuman()).toBe(t.seatA);
}

describe('the last person at the table gets the solo rules (З401)', () => {
  it('its drop pauses the match past 2 min; its return resumes; the absent friend keeps the seat', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    expect(room.solo).toBeNull();
    await friendGone(t);
    expect(room.lonePause?.paused).toBe(false);

    await t.a.room.leave(false);
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    shift(t.matchId, 10 * MIN);
    await settle();
    expect(room.match?.state.status).not.toBe('finished');
    expect(room.match?.journal.some((e) => e.action.type === 'SYS_NO_HUMANS')).toBe(false);

    const a2 = await rejoin(t.matchId, t.tokenA);
    await until(() => (room.lonePause?.paused === false ? true : undefined), 'resumed');
    expect(notices(a2, 'soloPause')).toBe(0);
    // The friend is still a person of this match: back at once, the seat is theirs again.
    const b2 = await rejoin(t.matchId, t.tokenB);
    await until(
      () =>
        last(a2, 'presence')?.seats.find((s) => s.seat === t.seatB)?.control === 'human'
          ? true
          : undefined,
      'B back',
    );
    expect(room.match?.state.status).not.toBe('finished');
    await a2.room.leave();
    await b2.room.leave();
  });

  it('a pause past 30 min ends the match by capital, as a solo pause does', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await friendGone(t);
    await t.a.room.leave(false);
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    shift(t.matchId, 31 * MIN);
    await settle();
    // A role pick that stood runs its timer again first.
    shift(t.matchId, 30_000);
    await until(
      () => (room.match?.state.status === 'finished' ? true : undefined),
      'finished after the pause',
    );
    expect(room.match?.journal.some((e) => e.action.type === 'SYS_NO_HUMANS')).toBe(true);
  });

  it('the friend coming back during the pause ends it, and the match goes on with the host away', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await friendGone(t);
    await t.a.room.leave(false);
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    shift(t.matchId, 5 * MIN);
    await settle();

    const b2 = await rejoin(t.matchId, t.tokenB);
    await until(() => (room.lonePause?.paused === false ? true : undefined), 'resumed by B');
    shift(t.matchId, 3 * MIN);
    await settle();
    expect(room.match?.state.status).not.toBe('finished');
    await b2.room.leave();
  });

  it('two who drop together: the 2 min all-gone end stands (D157); both back in time goes on', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    const bothDown = (): boolean =>
      room.seatPresence?.connected(t.seatA) === false &&
      room.seatPresence.connected(t.seatB) === false;
    await t.a.room.leave(false);
    await t.b.room.leave(false);
    await until(() => (bothDown() ? true : undefined), 'both down');
    shift(t.matchId, MIN);
    await settle();
    expect(room.lonePause?.paused).toBe(false);
    const a2 = await rejoin(t.matchId, t.tokenA);
    const b2 = await rejoin(t.matchId, t.tokenB);
    shift(t.matchId, 2 * MIN);
    await settle();
    expect(room.match?.state.status).not.toBe('finished');

    await a2.room.leave(false);
    await b2.room.leave(false);
    await until(() => (bothDown() ? true : undefined), 'both down again');
    shift(t.matchId, 61_000);
    await settle();
    shift(t.matchId, 61_000);
    await until(() => (room.match?.state.status === 'finished' ? true : undefined), 'finished');
    expect(room.lonePause?.paused).toBe(false);
    expect(room.match?.journal.some((e) => e.action.type === 'SYS_NO_HUMANS')).toBe(true);
  });

  it('the last person leaving with «Вийти» holds no pause', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await friendGone(t);
    await t.a.room.leave(true);
    shift(t.matchId, 61_000);
    await settle();
    expect(room.lonePause?.paused).toBe(false);
    shift(t.matchId, 61_000);
    await until(() => (room.match?.state.status === 'finished' ? true : undefined), 'finished');
  });

  it('the last person who surrendered holds no pause', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await friendGone(t);
    const statusA = (): string | undefined =>
      last(t.a, 'state')?.state.seats.find((s) => s.seat === t.seatA)?.status;
    for (let i = 0; i < 100 && statusA() !== 'surrendered'; i++) {
      t.a.room.send('action', {
        clientActionId: randomUUID(),
        seatId: t.seatA,
        action: { type: 'FORFEIT' },
      });
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(statusA()).toBe('surrendered');
    await t.a.room.leave(false);
    shift(t.matchId, 61_000);
    await settle();
    expect(room.lonePause?.paused).toBe(false);
    shift(t.matchId, 61_000);
    await until(() => (room.match?.state.status === 'finished' ? true : undefined), 'finished');
  });

  it('a hidden tab of the last person pauses («Запас» stands); with the friend at the table it does not', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    t.a.room.send('seat', { type: 'presence', state: 'background' });
    await settle();
    expect(room.lonePause?.paused).toBe(false);
    t.a.room.send('seat', { type: 'presence', state: 'foreground' });

    await friendGone(t);
    t.a.room.send('seat', { type: 'presence', state: 'background' });
    await until(() => (notices(t.a, 'soloPause') === 1 ? true : undefined), 'paused');
    expect(last(t.a, 'timers')?.deadlines).toEqual([]);
    t.a.room.send('seat', { type: 'presence', state: 'foreground' });
    await until(() => (notices(t.a, 'resumed') >= 1 ? true : undefined), 'resumed');
    expect(room.lonePause?.paused).toBe(false);
    await t.a.room.leave();
  });

  it('a friend called in during the pause ends it; the clock runs again', async () => {
    const host = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 4,
      }),
    );
    await until(() => last(host, 'lobby'), 'lobby');
    host.room.send('host', { type: 'start' });
    const presence = await until(() => last(host, 'presence'), 'presence');
    const matchId = host.room.roomId;
    const room = internals(matchId);
    const bots = presence.seats.filter((x) => x.control === 'bot').map((x) => x.seat);
    const [seatB, seatC] = bots;
    if (seatB === undefined || seatC === undefined) throw new Error('no bot seats');
    const call = async (invite: string, seat: number): Promise<Player> => {
      invites.set(invite, { matchId, seat });
      const p = track(
        await new Client(ENDPOINT).joinById(matchId, {
          protocolVersion: PROTOCOL_VERSION,
          matchId,
          invite,
        }),
      );
      await until(() => last(p, 'welcome'), 'welcome of the friend');
      return p;
    };

    const b = await call('Friend0001', seatB);
    expect(room.solo).toBeNull();
    const seatA = (await until(() => last(host, 'welcome'), 'welcome')).seat;
    await friendGone({ a: host, b, seatA: seatA ?? -1, seatB, tokenA: '', tokenB: '', matchId });
    host.room.send('seat', { type: 'presence', state: 'background' });
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    expect(room.timers?.standingStill).toBe(true);

    const c = await call('Friend0002', seatC);
    await until(() => (room.lonePause?.paused === false ? true : undefined), 'resumed');
    expect(room.timers?.standingStill).toBe(false);
    await c.room.leave();
    await host.room.leave();
  });
});
