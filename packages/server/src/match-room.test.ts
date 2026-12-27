/**
 * Room lifecycle end to end (#40): a real Colyseus server in this process and @colyseus/sdk clients over
 * WebSocket, the "equivalent" of @colyseus/testing.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import {
  KICKED_CLOSE_CODE,
  PROTOCOL_VERSION,
  REPLACED_CLOSE_CODE,
  ROOM_EXPIRED_CLOSE_CODE,
  ServerMessage,
} from '@rollisle/protocol';
import { legalOptions, pendingDecisions } from '@rollisle/bots';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom, RECONNECT_WINDOW_SEC, WAITING_ROOM_TTL_MS } from './match-room.ts';
import { replay, type Match } from './match.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 26_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const MESSAGE_TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'timers',
  'events',
  'accepted',
  'rejected',
];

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
  readonly closed: Promise<number>;
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of MESSAGE_TYPES) {
    room.onMessage(t, (m: unknown) => {
      // Every message the room sends must pass the protocol schema.
      inbox.push(ServerMessage.parse(m));
    });
  }
  room.reconnection.enabled = false;
  const closed = new Promise<number>((r) => room.onLeave.once((code: number) => r(code)));
  return { room, inbox, closed };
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

async function create(seats: number): Promise<Player> {
  return track(
    await new Client(ENDPOINT).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats }),
  );
}

async function joinCode(code: string): Promise<Player> {
  return track(
    await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
}

async function codeOf(p: Player): Promise<string> {
  return (await until(() => last(p, 'lobby'), 'lobby')).code;
}

const refused = (p: Promise<unknown>): Promise<string> =>
  p.then(
    () => 'joined',
    (e: unknown) => String(e),
  );

describe('match room lifecycle (D86, D87, D122)', () => {
  // Short reconnection windows, so the tests can wait them out.
  beforeAll(() => {
    MatchRoom.reconnectWindowSec = 1;
  });
  afterAll(() => {
    MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  });

  it('2 clients join by code, the host starts, both receive the started match', async () => {
    const a = await create(4);
    const code = await codeOf(a);
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    const joinedA = await until(() => last(a, 'joined'), 'joined A');
    expect(joinedA.slot).toBe(0);
    expect(joinedA.matchId).toBe(a.room.roomId);

    const b = await joinCode(code);
    expect(b.room.roomId).toBe(a.room.roomId);
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
    // B's own lobby may still be on its way when A already shows both.
    const lobbyB = await until(
      () => (last(b, 'lobby')?.members.length === 2 ? last(b, 'lobby') : undefined),
      'lobby of 2 at B',
    );
    expect(lobbyB.host).toBe(0);
    expect(lobbyB.you).toBe(1);

    // Only the host starts.
    b.room.send('host', { type: 'start' });
    const r = await until(() => last(b, 'rejected'), 'rejection');
    expect(r.code).toBe('NOT_HOST');

    a.room.send('host', { type: 'start' });
    const [wa, wb] = await Promise.all([
      until(() => last(a, 'welcome'), 'welcome A'),
      until(() => last(b, 'welcome'), 'welcome B'),
    ]);
    expect(wa.seat).not.toBeNull();
    expect(wb.seat).not.toBeNull();
    expect(wa.seat).not.toBe(wb.seat);
    expect(wa.config.board).toHaveLength(32);

    // Started: 4 seats (2 humans, 2 bots), role pick, seq 2 (SYS_START + SYS_ROLE_OFFERS).
    const sa = await until(() => last(a, 'state'), 'state A');
    // SYS_START and SYS_ROLE_OFFERS (#41).
    expect(sa.state.seq).toBe(2);
    expect(sa.state.status).toBe('rolePick');
    expect(sa.state.seats).toHaveLength(4);
    expect(sa.state.seats.filter((s) => s.playerRef.startsWith('bot-'))).toHaveLength(2);
    expect(JSON.stringify(sa.state)).not.toContain('drawPile":[');

    // The code is released: nobody joins the started match by it.
    expect(await refused(joinCode(code))).not.toBe('joined');
    await a.room.leave();
    await b.room.leave();
  });

  it('a join without a code or with a wrong code is refused', async () => {
    const a = await create(2);
    await codeOf(a);
    expect(
      await refused(new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION })),
    ).not.toBe('joined');
    expect(await refused(joinCode('AAAAAA'))).not.toBe('joined');
    await a.room.leave();
  });

  it('refuses a different protocol version', async () => {
    expect(
      await refused(
        new Client(ENDPOINT).create(MATCH_ROOM, {
          protocolVersion: PROTOCOL_VERSION + 1,
          seats: 2,
        }),
      ),
    ).toContain('protocol version');
  });

  it('a full waiting room refuses one more member', async () => {
    const a = await create(2);
    const code = await codeOf(a);
    const b = await joinCode(code);
    expect(await refused(joinCode(code))).not.toBe('joined');
    await a.room.leave();
    await b.room.leave();
  });

  it('the host kicks before the start; the kicked socket closes', async () => {
    const a = await create(3);
    const code = await codeOf(a);
    const b = await joinCode(code);
    a.room.send('host', { type: 'kick', slot: 1 });
    expect(await b.closed).toBe(KICKED_CLOSE_CODE);
    await until(() => (last(a, 'lobby')?.members.length === 1 ? true : undefined), 'lobby of 1');
    await a.room.leave();
  });

  it('when the host leaves, the next member becomes host', async () => {
    const a = await create(3);
    const code = await codeOf(a);
    const b = await joinCode(code);
    await until(() => (last(b, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
    await a.room.leave();
    const lobby = await until(
      () => (last(b, 'lobby')?.members.length === 1 ? last(b, 'lobby') : undefined),
      'host change',
    );
    expect(lobby.host).toBe(1);
    await b.room.leave();
  });

  it('rejoin by matchId and seat token: same seat, old socket replaced', async () => {
    const a = await create(2);
    const code = await codeOf(a);
    const token = (await until(() => last(a, 'joined'), 'joined')).seatToken;
    const b = await joinCode(code);
    a.room.send('host', { type: 'start' });
    const seat = (await until(() => last(a, 'welcome'), 'welcome')).seat;

    const a2 = track(
      await new Client(ENDPOINT).joinById(a.room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: a.room.roomId,
        seatToken: token,
      }),
    );
    expect(await a.closed).toBe(REPLACED_CLOSE_CODE);
    expect((await until(() => last(a2, 'welcome'), 'welcome again')).seat).toBe(seat);
    expect((await until(() => last(a2, 'state'), 'state again')).state.seq).toBe(2);

    expect(
      await refused(
        new Client(ENDPOINT).joinById(a.room.roomId, {
          protocolVersion: PROTOCOL_VERSION,
          matchId: a.room.roomId,
          seatToken: 'forged',
        }),
      ),
    ).toContain('unknown seat token');
    await a2.room.leave();
    await b.room.leave();
  });

  it('the waiting room closes after 30 minutes without a start', async () => {
    const a = await create(2);
    await codeOf(a);
    const room = matchMaker.getLocalRoomById(a.room.roomId);
    if (room === undefined) throw new Error('room not in this process');
    // Move the room clock's time source: the room ticks it on its own interval.
    const t0 = room.clock.currentTime;
    const clock = room.clock as unknown as { now: () => number };
    clock.now = () => t0 + WAITING_ROOM_TTL_MS - 60_000;
    await new Promise((r) => setTimeout(r, 150));
    expect(a.room.connection.isOpen).toBe(true);
    clock.now = () => t0 + WAITING_ROOM_TTL_MS + 1;
    expect(await a.closed).toBe(ROOM_EXPIRED_CLOSE_CODE);
  });

  it('rejoin while the old socket is in its reconnection window keeps the member and its slot', async () => {
    const a = await create(3);
    const code = await codeOf(a);
    const token = (await until(() => last(a, 'joined'), 'joined')).seatToken;
    const b = await joinCode(code);
    await until(() => (last(b, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
    // Not consented: the room opens a reconnection window for this socket (1 s here).
    await a.room.leave(false);
    const a2 = track(
      await new Client(ENDPOINT).joinById(a.room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: a.room.roomId,
        seatToken: token,
      }),
    );
    await until(() => last(a2, 'lobby'), 'lobby after rejoin');
    // Past the old socket's window: its expiry must not evict the member.
    await new Promise((r) => setTimeout(r, 1300));
    const c = await joinCode(code);
    expect((await until(() => last(c, 'joined'), 'joined C')).slot).toBe(2);
    const lobby = await until(
      () => (last(b, 'lobby')?.members.length === 3 ? last(b, 'lobby') : undefined),
      'lobby of 3',
    );
    expect(lobby.host).toBe(0);
    expect(lobby.members.every((m) => m.connected)).toBe(true);
    for (const p of [a2, b, c]) await p.room.leave();
  });

  it('kicking a dropped member ends its window: a newcomer in that slot stays', async () => {
    const a = await create(3);
    const code = await codeOf(a);
    const b = await joinCode(code);
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
    await b.room.leave(false);
    await until(
      () => (last(a, 'lobby')?.members.some((m) => !m.connected) === true ? true : undefined),
      'b shown as disconnected',
    );
    a.room.send('host', { type: 'kick', slot: 1 });
    await until(() => (last(a, 'lobby')?.members.length === 1 ? true : undefined), 'lobby of 1');
    const c = await joinCode(code);
    expect((await until(() => last(c, 'joined'), 'joined C')).slot).toBe(1);
    // Past the kicked socket's window: its expiry must not evict the newcomer.
    await new Promise((r) => setTimeout(r, 1300));
    expect(last(a, 'lobby')?.members.map((m) => m.slot)).toEqual([0, 1]);
    for (const p of [a, c]) await p.room.leave();
  });

  it('actions: accepted with seq, repeat answered alike, bad envelopes rejected (#41)', async () => {
    const a = await create(2);
    await codeOf(a);
    a.room.send('host', { type: 'start' });
    const seat = (await until(() => last(a, 'welcome'), 'welcome')).seat;
    const st = (await until(() => last(a, 'state'), 'state')).state;
    if (seat === null) throw new Error('no seat');
    const role = st.rolePick?.offers[seat]?.[0];
    if (role === undefined) throw new Error('no offer');
    const id = '6f1c2a7e-0000-4000-8000-000000000001';
    const envelope = { clientActionId: id, seatId: seat, action: { type: 'PICK_ROLE', role } };

    a.room.send('action', envelope);
    const ok = await until(() => last(a, 'accepted'), 'accepted');
    expect(ok).toEqual({ type: 'accepted', clientActionId: id, seq: 3 });
    await until(() => (last(a, 'state')?.state.seq === 3 ? true : undefined), 'state seq 3');

    const before = a.inbox.length;
    a.room.send('action', envelope);
    await until(() => (a.inbox.length > before ? true : undefined), 'repeat answer');
    expect(a.inbox.slice(before)).toEqual([{ type: 'accepted', clientActionId: id, seq: 3 }]);

    const rejections = async (msg: unknown): Promise<string> => {
      const n = a.inbox.filter((m) => m.type === 'rejected').length;
      a.room.send('action', msg);
      return (
        await until(
          () =>
            a.inbox.filter((m) => m.type === 'rejected').length > n
              ? last(a, 'rejected')
              : undefined,
          'rejection',
        )
      ).code;
    };
    const id2 = '6f1c2a7e-0000-4000-8000-000000000002';
    expect(
      await rejections({ ...envelope, clientActionId: id2, action: { type: 'SYS_START' } }),
    ).toBe('INVALID_MESSAGE');
    expect(await rejections({ ...envelope, clientActionId: id2, seatId: (seat + 1) % 2 })).toBe(
      'NOT_YOUR_SEAT',
    );
    expect(await rejections({ ...envelope, clientActionId: id2, action: { type: 'ROLL' } })).toBe(
      'WRONG_PHASE',
    );
    expect(
      await rejections({
        ...envelope,
        clientActionId: id2,
        pad: Array.from({ length: 9000 }, () => 1),
      }),
    ).toBe('FRAME_TOO_LARGE');
    // Token bucket: a burst of 30 gets at least one RATE_LIMITED.
    const n = a.inbox.length;
    for (let i = 0; i < 30; i++) a.room.send('action', envelope);
    await until(
      () =>
        a.inbox.slice(n).some((m) => m.type === 'rejected' && m.code === 'RATE_LIMITED')
          ? true
          : undefined,
      'rate limit',
    );
    await a.room.leave();
  });

  /** Moves room time `ms` ahead: match timers and the Colyseus clock that wakes them (#42). */
  function shiftTime(roomId: string, ms: number): () => void {
    const room = matchMaker.getLocalRoomById(roomId);
    if (room === undefined) throw new Error('room not in this process');
    const clock = room.clock as unknown as { now: () => number };
    const clockNow = clock.now;
    clock.now = () => clockNow() + ms;
    MatchRoom.now = () => Date.now() + ms;
    return () => {
      clock.now = clockNow;
      MatchRoom.now = () => Date.now();
    };
  }

  async function startSolo(): Promise<{ a: Player; seat: number; role: string }> {
    const a = await create(2);
    await codeOf(a);
    a.room.send('host', { type: 'start' });
    const seat = (await until(() => last(a, 'welcome'), 'welcome')).seat;
    const st = (await until(() => last(a, 'state'), 'state')).state;
    const role = seat === null ? undefined : st.rolePick?.offers[seat]?.[0];
    if (seat === null || role === undefined) throw new Error('no seat');
    const timers = await until(() => last(a, 'timers'), 'timers');
    expect(timers.deadlines).toEqual([
      { scope: 'rolePick', seat: null, msLeft: expect.any(Number) },
    ]);
    expect(timers.deadlines[0]?.msLeft).toBeGreaterThan(9_000);
    return { a, seat, role };
  }

  it('timers: the role pick runs out by itself and the match goes on (#42)', async () => {
    const { a, seat, role } = await startSolo();
    a.room.send('action', {
      clientActionId: '6f1c2a7e-0000-4000-8000-000000000011',
      seatId: seat,
      action: { type: 'PICK_ROLE', role },
    });
    await until(() => last(a, 'accepted'), 'accepted');
    // The bot seat never picks: the room's own wake-up resolves the roles after 10 s.
    const restore = shiftTime(a.room.roomId, 11_000);
    try {
      const st = await until(
        () => (last(a, 'state')?.state.status === 'playing' ? last(a, 'state') : undefined),
        'roles resolved by the timer',
      );
      expect(st.state.seats.every((x) => x.role !== null)).toBe(true);
      const t = await until(
        () =>
          last(a, 'timers')?.deadlines[0]?.scope === 'turnStep' ? last(a, 'timers') : undefined,
        'turn step timer',
      );
      expect(t.deadlines[0]?.msLeft).toBeGreaterThan(30_000);
    } finally {
      restore();
    }
    await a.room.leave();
  });

  it('timers: an action after its deadline finds the default applied (D85)', async () => {
    const { a, seat, role } = await startSolo();
    // Only match time moves: the deadline passed, but no wake-up ran yet.
    MatchRoom.now = () => Date.now() + 11_000;
    try {
      a.room.send('action', {
        clientActionId: '6f1c2a7e-0000-4000-8000-000000000012',
        seatId: seat,
        action: { type: 'PICK_ROLE', role },
      });
      expect((await until(() => last(a, 'rejected'), 'late action')).code).toBe('WRONG_PHASE');
      expect(last(a, 'state')?.state.status).toBe('playing');
    } finally {
      MatchRoom.now = () => Date.now();
    }
    await a.room.leave();
  });

  it('spectators and per-seat events (#45)', async () => {
    const spectate = (matchId: string): Promise<Room> =>
      new Client(ENDPOINT).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        spectate: true,
      });
    const a = await create(2);
    await codeOf(a);
    // Nothing to watch before the start.
    expect(await refused(spectate(a.room.roomId))).not.toBe('joined');
    const { seat, role } = await (async () => {
      a.room.send('host', { type: 'start' });
      const s = (await until(() => last(a, 'welcome'), 'welcome')).seat;
      const st = (await until(() => last(a, 'state'), 'state')).state;
      const r = s === null ? undefined : st.rolePick?.offers[s]?.[0];
      if (s === null || r === undefined) throw new Error('no seat');
      return { seat: s, role: r };
    })();
    // The seat got its own role offer as an event, and no one else's.
    const offered = await until(() => last(a, 'events'), 'events');
    expect(offered.seq).toBe(2);
    expect(offered.events).toEqual([
      { type: 'ROLE_OFFERED', payload: { seat, roles: expect.any(Array) } },
    ]);

    const v = track(await spectate(a.room.roomId));
    expect((await until(() => last(v, 'welcome'), 'spectator welcome')).seat).toBeNull();
    const vs = (await until(() => last(v, 'state'), 'spectator state')).state;
    expect(vs.rolePick).toEqual({ offers: {}, picks: {} });
    expect(vs.trades).toEqual({});

    // A spectator cannot act.
    v.room.send('action', {
      clientActionId: '6f1c2a7e-0000-4000-8000-000000000045',
      seatId: seat,
      action: { type: 'PICK_ROLE', role },
    });
    expect((await until(() => last(v, 'rejected'), 'spectator rejected')).code).toBe(
      'NOT_YOUR_SEAT',
    );

    // The seat picks: its own ROLE_PICKED reaches it, the spectator sees a new state but not the pick.
    a.room.send('action', {
      clientActionId: '6f1c2a7e-0000-4000-8000-000000000046',
      seatId: seat,
      action: { type: 'PICK_ROLE', role },
    });
    const accepted = await until(() => last(a, 'accepted'), 'accepted');
    await until(
      () => (last(a, 'events')?.seq === accepted.seq ? true : undefined),
      'own pick event',
    );
    expect(last(a, 'events')?.events).toEqual([{ type: 'ROLE_PICKED', payload: { seat, role } }]);
    await until(
      () => (last(v, 'state')?.state.seq === accepted.seq ? true : undefined),
      'spectator state after the pick',
    );
    expect(v.inbox.filter((m) => m.type === 'events')).toEqual([]);
    expect(last(v, 'state')?.state.rolePick).toEqual({ offers: {}, picks: {} });
    await v.room.leave();
    await a.room.leave();
  });

  it('1 human + 4 bots play to the end; bots act through the action pipeline (#43)', async () => {
    MatchRoom.botDelayMs = 0;
    const a = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 5,
        limitMin: 15,
      }),
    );
    await codeOf(a);
    const room = matchMaker.getLocalRoomById(a.room.roomId);
    if (room === undefined) throw new Error('room not in this process');
    const clock = room.clock as unknown as { now: () => number };
    const clockNow = clock.now;
    let offset = 0;
    clock.now = () => clockNow() + offset;
    MatchRoom.now = () => Date.now() + offset;
    try {
      a.room.send('host', { type: 'start' });
      const seat = (await until(() => last(a, 'welcome'), 'welcome')).seat;
      if (seat === null) throw new Error('no seat');
      const inner = room as unknown as { match: Match };
      let id = 0;
      for (let tick = 0; tick < 3000 && inner.match.state.status !== 'finished'; tick++) {
        const s = inner.match.state;
        // The human plays the safe default of each decision it is asked, as a client would.
        const p = pendingDecisions(s).find((x) => x.seat === seat);
        const intent = p === undefined ? undefined : legalOptions(s, seat, p.decision)[0];
        if (intent !== undefined) {
          a.room.send('action', {
            clientActionId: `6f1c2a7e-0000-4000-8000-${(++id).toString(16).padStart(12, '0')}`,
            seatId: seat,
            action: intent,
          });
        }
        // Room time runs fast, so the 15 min match clock reaches its limit.
        offset += 3000;
        await new Promise((r) => setTimeout(r, 5));
      }
      const st = await until(
        () => (last(a, 'state')?.state.status === 'finished' ? last(a, 'state') : undefined),
        'finished state',
      );
      expect(st.state.result).not.toBeNull();
      const journal = inner.match.journal;
      const botSeats = st.state.seats.filter((x) => x.seat !== seat).map((x) => x.seat);
      expect(botSeats).toHaveLength(4);
      // Every bot seat acted, journaled like a client's action with its own id.
      for (const b of botSeats) {
        const own = journal.filter((e) => e.actor === b);
        expect(own.length).toBeGreaterThan(0);
        expect(own.every((e) => e.clientActionId !== undefined)).toBe(true);
      }
      expect(replay(journal)).toEqual(inner.match.state);
    } finally {
      clock.now = clockNow;
      MatchRoom.now = () => Date.now();
      MatchRoom.botDelayMs = BOT_DELAY_MS;
    }
    await a.room.leave();
  }, 60_000);

  it('a timer-fired action is followed by its notice (#174)', async () => {
    MatchRoom.botDelayMs = 60_000;
    const a = await create(2);
    const notices: unknown[] = [];
    a.room.onMessage('notice', (m: unknown) => notices.push(ServerMessage.parse(m)));
    await codeOf(a);
    a.room.send('host', { type: 'start' });
    await until(() => last(a, 'state'), 'state');
    const restore = shiftTime(a.room.roomId, 11_000);
    try {
      const n = await until(() => notices[0], 'notice');
      expect(n).toMatchObject({ type: 'notice', notice: { kind: 'timeout', scope: 'rolePick' } });
    } finally {
      restore();
      MatchRoom.botDelayMs = BOT_DELAY_MS;
    }
    await a.room.leave();
  });
});
