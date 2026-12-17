/** #96: the room sends ledger hints only to their own seat, honours «Підказки» off and adds the D154 budget. */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { legalOptions, pendingDecisions } from '@rollisle/bots';
import type { SeatId } from '@rollisle/engine';
import {
  HINT_BUDGET_MS,
  PROTOCOL_VERSION,
  ServerMessage,
  type HintMessage,
} from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import type { RoomHints } from './ledger/room-hints.ts';
import type { Match } from './match.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';
import type { RoomTimers } from './timers.ts';

const PORT = 29_000 + (process.pid % 1000);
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
  readonly inbox: ServerMessage[];
}

function track(room: Room): Player {
  const inbox: ServerMessage[] = [];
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

const of = <T extends ServerMessage['type']>(p: Player, type: T) =>
  p.inbox.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);

interface Inner {
  match: Match;
  hints: RoomHints;
  timers: RoomTimers;
}

describe('ledger hints in the room (#96)', () => {
  it('a hint reaches its seat only; «Підказки» off is kept per person; the budget goes to the timers', async () => {
    const a = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 2,
        limitMin: 40,
        hints: true,
      }),
    );
    const lobby = await until(() => of(a, 'lobby')[0], 'lobby');
    const code = lobby.code;
    if (code === null) throw new Error('no code');
    const b = track(
      await new Client(ENDPOINT).join(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        code,
        hints: false,
      }),
    );
    await until(() => of(b, 'joined')[0], 'joined B');
    a.room.send('host', { type: 'start' });
    const seatA = (await until(() => of(a, 'welcome')[0], 'welcome A')).seat;
    const seatB = (await until(() => of(b, 'welcome')[0], 'welcome B')).seat;
    if (seatA === null || seatB === null) throw new Error('no seat');
    const v = track(
      await new Client(ENDPOINT).joinById(a.room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: a.room.roomId,
        spectate: true,
      }),
    );
    await until(() => of(v, 'state')[0], 'spectator state');

    const room = matchMaker.getLocalRoomById(a.room.roomId);
    if (room === undefined) throw new Error('room not in this process');
    const inner = room as unknown as Inner;
    const seats = (inner.hints as unknown as { seats: Map<SeatId, { hints: boolean }> }).seats;
    expect(seats.get(seatA)?.hints).toBe(true);
    expect(seats.get(seatB)?.hints).toBe(false);

    // The rules are unit-tested; here the room's delivery: the next observation yields a hint for A with a budget.
    const hint: HintMessage = { type: 'hint', concept: 'L03', params: { side: 'payer' } };
    vi.spyOn(inner.hints, 'observe').mockReturnValueOnce({
      sends: new Map([[seatA, [hint]]]),
      budgetMs: HINT_BUDGET_MS,
    });
    const sync = vi.spyOn(inner.timers, 'sync');
    const s = inner.match.state;
    const p = pendingDecisions(s).find((x) => x.seat === seatA);
    const intent = p === undefined ? undefined : legalOptions(s, seatA, p.decision)[0];
    if (intent === undefined) throw new Error('no decision for A');
    a.room.send('action', {
      clientActionId: '6f1c2a7e-0000-4000-8000-000000000096',
      seatId: seatA,
      action: intent,
    });
    expect(await until(() => of(a, 'hint')[0], 'hint to A')).toEqual(hint);
    expect(sync.mock.calls.some((c) => c[3] === HINT_BUDGET_MS)).toBe(true);
    // Let any stray message land before checking that nobody else got it.
    await new Promise((r) => setTimeout(r, 100));
    expect(of(b, 'hint')).toEqual([]);
    expect(of(v, 'hint')).toEqual([]);
    await Promise.all([a.room.leave(), b.room.leave(), v.room.leave()]);
  });

  it('real hints reach a person playing with bots, bot and timer actions included', async () => {
    MatchRoom.botDelayMs = 0;
    const a = track(
      await new Client(ENDPOINT).create(MATCH_ROOM, {
        protocolVersion: PROTOCOL_VERSION,
        seats: 3,
        limitMin: 15,
      }),
    );
    await until(() => of(a, 'lobby')[0], 'lobby');
    const room = matchMaker.getLocalRoomById(a.room.roomId);
    if (room === undefined) throw new Error('room not in this process');
    const clock = room.clock as unknown as { now: () => number };
    const clockNow = clock.now;
    let offset = 0;
    clock.now = () => clockNow() + offset;
    MatchRoom.now = () => Date.now() + offset;
    try {
      a.room.send('host', { type: 'start' });
      const seat = (await until(() => of(a, 'welcome')[0], 'welcome')).seat;
      if (seat === null) throw new Error('no seat');
      const inner = room as unknown as Inner;
      let id = 0;
      for (let tick = 0; tick < 3000 && of(a, 'hint').length < 2; tick++) {
        const s = inner.match.state;
        if (s.status === 'finished') break;
        const p = pendingDecisions(s).find((x) => x.seat === seat);
        const intent = p === undefined ? undefined : legalOptions(s, seat, p.decision)[0];
        if (intent !== undefined)
          a.room.send('action', {
            clientActionId: `6f1c2a7e-0000-4000-8000-${(++id).toString(16).padStart(12, '0')}`,
            seatId: seat,
            action: intent,
          });
        offset += 3000;
        await new Promise((r) => setTimeout(r, 5));
      }
      expect(of(a, 'hint').length).toBeGreaterThanOrEqual(2);
    } finally {
      clock.now = clockNow;
      MatchRoom.now = () => Date.now();
      MatchRoom.botDelayMs = BOT_DELAY_MS;
    }
    await a.room.leave();
  }, 60_000);
});
