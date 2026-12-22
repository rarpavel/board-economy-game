/** «Пауза в соло» and «Без таймерів» in a live room (#68 rules 2–3), over a real Colyseus server. */
import { randomUUID } from 'node:crypto';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { pendingDecisions } from '@rollisle/bots';
import type { SeatId } from '@rollisle/engine';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Match } from './match.ts';
import { MatchRoom } from './match-room.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 29_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'presence',
  'timers',
  'events',
  'accepted',
  'rejected',
  'notice',
];
const MIN = 60_000;

let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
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
  MatchRoom.botDelayMs = BOT_DELAY_MS;
});

function matchOf(roomId: string): Match {
  const room = matchMaker.getLocalRoomById(roomId) as unknown as { match: Match } | undefined;
  if (room === undefined) throw new Error('room not in this process');
  return room.match;
}

async function startSolo(noTimers: boolean): Promise<{ p: Player; seat: number; id: string }> {
  const p = track(
    await new Client(ENDPOINT).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
  );
  await until(() => last(p, 'lobby'), 'lobby');
  if (noTimers) {
    p.room.send('host', { type: 'settings', settings: { noTimers: true } });
    await until(() => (last(p, 'lobby')?.settings?.noTimers === true ? true : undefined), 'set');
  }
  p.room.send('host', { type: 'start' });
  const seat = (await until(() => last(p, 'welcome'), 'welcome')).seat;
  if (seat === null) throw new Error('no seat');
  return { p, seat, id: p.room.roomId };
}

describe('«Без таймерів» (#68 rule 2)', () => {
  it('nothing times out; 3 min → «Продовжити?»; 10 min → pause; the clock stood; «Продовжити» goes on', async () => {
    MatchRoom.botDelayMs = 0;
    const { p, seat, id } = await startSolo(true);
    // Round-4 audit u4 M4: the role pick has no timer either while the person picks (Р6-К5).
    await until(() => {
      const s = matchOf(id).state;
      const left = pendingDecisions(s);
      return s.status === 'rolePick' && left.length === 1 && left[0]?.seat === seat
        ? true
        : undefined;
    }, 'bots picked');
    shift(id, MIN);
    await new Promise((r) => setTimeout(r, 200));
    const picking = matchOf(id).state;
    expect(picking.status).toBe('rolePick');
    expect(last(p, 'timers')?.deadlines.some((d) => d.scope === 'rolePick')).toBe(false);
    p.room.send('action', {
      clientActionId: randomUUID(),
      seatId: seat,
      action: { type: 'PICK_ROLE', role: picking.rolePick?.offers[seat as SeatId]?.[0] },
    });
    // Bot turns until the match waits for the person's own turn.
    for (let i = 0; i < 200; i++) {
      const s = matchOf(id).state;
      const mine = pendingDecisions(s).some((x) => x.seat === seat && x.decision.kind === 'turn');
      if (s.status === 'playing' && s.turn?.seat === seat && mine) break;
      shift(id, 5000);
      await new Promise((r) => setTimeout(r, 10));
    }
    const s0 = matchOf(id).state;
    expect(s0.turn?.seat).toBe(seat);
    // Past any animation window of the turn start.
    shift(id, 10_000);
    await new Promise((r) => setTimeout(r, 100));
    const seq = matchOf(id).state.seq;

    shift(id, 2 * MIN);
    await new Promise((r) => setTimeout(r, 200));
    expect(matchOf(id).state.seq).toBe(seq);
    expect(notices(p, 'stillThere')).toBe(0);

    shift(id, MIN);
    await until(() => (notices(p, 'stillThere') === 1 ? true : undefined), 'stillThere');
    const clockAsked = (await until(() => last(p, 'timers'), 'timers')).clockMs;
    expect(matchOf(id).state.seq).toBe(seq);

    shift(id, 7 * MIN);
    await until(() => (notices(p, 'soloPause') === 1 ? true : undefined), 'paused');
    const t = last(p, 'timers');
    expect(t?.deadlines).toEqual([]);
    // Only the person was deciding: the match clock did not move.
    expect(t?.clockMs).toBe(clockAsked);
    expect(matchOf(id).state.seq).toBe(seq);

    p.room.send('seat', { type: 'continue' });
    await until(() => (notices(p, 'resumed') === 1 ? true : undefined), 'resumed');
    expect(matchOf(id).state.status).toBe('playing');
    await p.room.leave();
  });
});

describe('«Пауза в соло» (#68 rule 3)', () => {
  it('background pauses, foreground goes on; a pause past 30 min ends the match', async () => {
    const { p, id } = await startSolo(false);
    await until(() => last(p, 'timers'), 'timers');
    p.room.send('seat', { type: 'presence', state: 'background' });
    await until(() => (notices(p, 'soloPause') === 1 ? true : undefined), 'paused');
    expect(last(p, 'timers')?.deadlines).toEqual([]);
    const seq = matchOf(id).state.seq;
    shift(id, 5 * MIN);
    await new Promise((r) => setTimeout(r, 200));
    // Nothing ran out while the match stood.
    expect(matchOf(id).state.seq).toBe(seq);

    p.room.send('seat', { type: 'presence', state: 'foreground' });
    await until(() => (notices(p, 'resumed') === 1 ? true : undefined), 'resumed');
    // It stood in the role pick: after 5 min of pause its timer starts again in full.
    const pick = last(p, 'timers')?.deadlines.find((d) => d.scope === 'rolePick');
    expect(pick?.msLeft).toBeGreaterThan(matchOf(id).state.settings.rolePickSec * 1000 - 1000);

    p.room.send('seat', { type: 'presence', state: 'background' });
    await until(() => (notices(p, 'soloPause') === 2 ? true : undefined), 'paused again');
    shift(id, 31 * MIN);
    await new Promise((r) => setTimeout(r, 200));
    // It stood in the role pick: that timer runs again, then the match ends by capital.
    shift(id, 30_000);
    await until(
      () => (last(p, 'state')?.state.status === 'finished' ? true : undefined),
      'finished',
    );
    expect(matchOf(id).journal.some((e) => e.action.type === 'SYS_NO_HUMANS')).toBe(true);
    await p.room.leave();
  });

  it('a room with two people ignores the tab state', async () => {
    const a = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 2,
      }),
    );
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = track(
      await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
    a.room.send('host', { type: 'start' });
    await until(() => last(a, 'welcome'), 'welcome');
    await until(() => last(b, 'welcome'), 'welcome B');
    a.room.send('seat', { type: 'presence', state: 'background' });
    a.room.send('seat', { type: 'continue' });
    await new Promise((r) => setTimeout(r, 200));
    expect(notices(a, 'soloPause') + notices(b, 'soloPause')).toBe(0);
    expect(a.inbox.some((m) => m.type === 'rejected')).toBe(false);
    await a.room.leave();
    await b.room.leave();
  });
});
