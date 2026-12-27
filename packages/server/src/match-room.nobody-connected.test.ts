/**
 * Scenario audit r7 group 3 (spec §25 З405, D665): a room with people pauses up to 30 min as soon as nobody at the
 * table is connected, whoever dropped first, when and for how long. The first one back ends the pause; the others are
 * substituted as usual. Who left with «Вийти» or surrendered is not at the table; with nobody at the table D157 holds.
 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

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
beforeAll(async () => {
  const port = await freePort();
  ENDPOINT = `http://127.0.0.1:${port}`;
  server = createGameServer();
  await server.listen(port);
});
afterAll(async () => {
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
  seatPresence: {
    loneHuman(): number | null;
    connected(seat: number): boolean;
    snapshot(): { seat: number; budgetMs: number }[];
  } | null;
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

async function downInRoom(t: Table, seat: number): Promise<void> {
  const room = internals(t.matchId);
  await until(
    () => (room.seatPresence?.connected(seat) === false ? true : undefined),
    `${seat} down`,
  );
}

const control = (p: Player, seat: number): string | undefined =>
  last(p, 'presence')?.seats.find((s) => s.seat === seat)?.control;

describe('nobody at the table connected pauses the match (З405)', () => {
  it('the friend never came, the host played 45 s and then is away 130 s: paused, the host back resumes', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await t.b.room.leave(false);
    await downInRoom(t, t.seatB);
    shift(t.matchId, 45_000);
    await settle();
    await t.a.room.leave(false);
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    shift(t.matchId, 130_000);
    await settle();
    expect(room.match?.state.status).not.toBe('finished');
    const a2 = await rejoin(t.matchId, t.tokenA);
    await until(() => (room.lonePause?.paused === false ? true : undefined), 'resumed');
    await a2.room.leave();
  });

  it('the friend dropped mid match, 40 s later the host for 140 s: paused; the friend back first resumes', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    shift(t.matchId, 20_000);
    await settle();
    await t.b.room.leave(false);
    await downInRoom(t, t.seatB);
    shift(t.matchId, 40_000);
    await settle();
    await t.a.room.leave(false);
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    shift(t.matchId, 140_000);
    await settle();
    expect(room.match?.state.status).not.toBe('finished');
    const b2 = await rejoin(t.matchId, t.tokenB);
    await until(() => (room.lonePause?.paused === false ? true : undefined), 'resumed by B');
    // The host, still away, is played by the substitute as usual.
    await until(() => (control(b2, t.seatA) === 'substitute' ? true : undefined), 'A substituted');
    expect(room.match?.state.status).not.toBe('finished');
    await b2.room.leave();
  });

  it('both drop together (shared Wi-Fi) for 3 min: paused; both back resume', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await t.a.room.leave(false);
    await t.b.room.leave(false);
    await downInRoom(t, t.seatA);
    await downInRoom(t, t.seatB);
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    shift(t.matchId, 3 * MIN);
    await settle();
    expect(room.match?.state.status).not.toBe('finished');
    const a2 = await rejoin(t.matchId, t.tokenA);
    const b2 = await rejoin(t.matchId, t.tokenB);
    await until(() => (room.lonePause?.paused === false ? true : undefined), 'resumed');
    expect(room.match?.state.status).not.toBe('finished');
    await a2.room.leave();
    await b2.room.leave();
  });

  it('nobody back within 30 min: the match ends by capital after the pause', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await t.a.room.leave(false);
    await downInRoom(t, t.seatA);
    shift(t.matchId, 10_000);
    await settle();
    await t.b.room.leave(false);
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    shift(t.matchId, 31 * MIN);
    await settle();
    shift(t.matchId, 30_000);
    await until(() => (room.match?.state.status === 'finished' ? true : undefined), 'finished');
    expect(room.match?.journal.some((e) => e.action.type === 'SYS_NO_HUMANS')).toBe(true);
  });

  it('one away while the other plays on: no pause, the one away is substituted', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await t.a.room.leave(false);
    await downInRoom(t, t.seatA);
    shift(t.matchId, 3 * MIN);
    await settle();
    expect(room.lonePause?.paused).toBe(false);
    await until(() => (control(t.b, t.seatA) === 'substitute' ? true : undefined), 'A substituted');
    expect(room.match?.state.status).not.toBe('finished');
    await t.b.room.leave();
  });

  it('the friend left with «Вийти», the host drops: paused for the host', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await t.b.room.leave(true);
    await downInRoom(t, t.seatB);
    await t.a.room.leave(false);
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    shift(t.matchId, 3 * MIN);
    await settle();
    expect(room.match?.state.status).not.toBe('finished');
  });

  it('everyone left with «Вийти»: nobody at the table, no pause, the match ends after 2 min (D157)', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    await t.a.room.leave(true);
    await t.b.room.leave(true);
    await downInRoom(t, t.seatA);
    await downInRoom(t, t.seatB);
    shift(t.matchId, 61_000);
    await settle();
    expect(room.lonePause?.paused).toBe(false);
    shift(t.matchId, 61_000);
    await until(() => (room.match?.state.status === 'finished' ? true : undefined), 'finished');
  });

  it('the host surrendered and watches; the friend drops: paused for the friend', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    // Past the role pick (its timer), into play.
    shift(t.matchId, 20_000);
    await settle();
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
    await t.b.room.leave(false);
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    shift(t.matchId, 3 * MIN);
    await settle();
    expect(room.match?.state.status).not.toBe('finished');
    await t.a.room.leave();
  });

  it('both connected with the tab hidden: paused («Запас» stands); one tab back resumes', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    t.a.room.send('seat', { type: 'presence', state: 'background' });
    await settle();
    expect(room.lonePause?.paused).toBe(false);
    t.b.room.send('seat', { type: 'presence', state: 'background' });
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    expect(last(t.a, 'timers')?.deadlines).toEqual([]);
    t.b.room.send('seat', { type: 'presence', state: 'foreground' });
    await until(() => (room.lonePause?.paused === false ? true : undefined), 'resumed');
    await t.a.room.leave();
    await t.b.room.leave();
  });

  it('the pause for a hidden tab spends no disconnect budget of one who dropped (review)', async () => {
    const t = await startTwoHumans();
    const room = internals(t.matchId);
    const budgetB = (): number | undefined =>
      room.seatPresence?.snapshot().find((x) => x.seat === t.seatB)?.budgetMs;
    await t.b.room.leave(false);
    await downInRoom(t, t.seatB);
    shift(t.matchId, 10_000);
    await settle();
    t.a.room.send('seat', { type: 'presence', state: 'background' });
    await until(() => (room.lonePause?.paused === true ? true : undefined), 'paused');
    const before = budgetB() ?? 0;
    shift(t.matchId, 5 * MIN);
    await settle();
    t.a.room.send('seat', { type: 'presence', state: 'foreground' });
    await until(() => (room.lonePause?.paused === false ? true : undefined), 'resumed');
    await settle();
    expect(budgetB()).toBeLessThan(before + 5_000);
    await t.a.room.leave();
  });
});
