/** Spec §25 З950: a challenge starts on join from its prepared table and leaves no trace in storage. */
import { randomUUID } from 'node:crypto';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ROOM_EXPIRED_CLOSE_CODE, ServerMessage } from '@rollisle/protocol';
import { CHALLENGES, type Challenge } from '@rollisle/protocol/challenges';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth, type MatchStore } from './persistence.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 21_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'timers',
  'events',
  'rejected',
  'rematch',
  'notice',
];

let server: Server;

beforeAll(async () => {
  const auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.botDelayMs = 60_000;
  server = createGameServer({ auth });
  await server.listen(PORT);
});
afterEach(() => {
  MatchRoom.persistence = null;
  MatchRoom.analytics = null;
  MatchRoom.ledger = null;
});
afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.botDelayMs = 2000;
  await server.gracefullyShutdown(false);
});

async function open(options: object): Promise<{ room: Room; inbox: ServerMessage[] }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const c = new Client(ENDPOINT);
  c.auth.token = ((await res.json()) as { token: string }).token;
  const room = await c.create(MATCH_ROOM, {
    protocolVersion: PROTOCOL_VERSION,
    ...options,
  });
  const inbox: ServerMessage[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { room, inbox };
}

async function first<T extends ServerMessage['type']>(
  inbox: ServerMessage[],
  type: T,
): Promise<Extract<ServerMessage, { type: T }>> {
  return vi.waitFor(
    () => {
      const m = inbox.find((x) => x.type === type);
      if (m === undefined) throw new Error(`no ${type}`);
      return m as Extract<ServerMessage, { type: T }>;
    },
    { timeout: 5000 },
  );
}

describe('challenge room (З950)', () => {
  it.each(CHALLENGES.map((c): [string, Challenge] => [c.id, c]))(
    '%s: the prepared table, the person first and to move',
    async (id, c) => {
      const { room, inbox } = await open({ challenge: id });
      const welcome = await first(inbox, 'welcome');
      expect(welcome.seat).toBe(0);
      const { state } = await first(inbox, 'state');
      expect(state.status).toBe('playing');
      expect(state.round).toBe(1);
      expect(state.turn).toMatchObject({ seat: 0, phase: 'preRoll' });
      const seats = [c.you, ...c.rivals];
      expect(state.seats.map((s) => [s.role, s.cash])).toEqual(seats.map((s) => [s.role, s.cash]));
      seats.forEach((s, seat) => {
        const held = state.cells.filter((x) => x.owner === seat);
        expect(held.map((x) => x.index)).toEqual(
          s.holdings.map((x) => x.cell).sort((a, b) => a - b),
        );
        for (const x of held) {
          const def = s.holdings.find((y) => y.cell === x.index);
          expect(x.level).toBe(def?.level ?? 0);
          expect(x.mortgage !== null).toBe(def?.mortgaged === true);
        }
      });
      const live = [...MatchRoom.live].find((r) => r.roomId === room.roomId);
      expect((live as unknown as { code: string | null }).code).toBeNull();
      await room.leave();
    },
  );

  it('closes as soon as its person leaves', async () => {
    const { room, inbox } = await open({ challenge: 'group' });
    await first(inbox, 'state');
    const id = room.roomId;
    expect([...MatchRoom.live].some((r) => r.roomId === id)).toBe(true);
    await room.leave();
    await vi.waitFor(() => {
      expect([...MatchRoom.live].some((r) => r.roomId === id)).toBe(false);
    });
  });

  it('stores no match, no events and no ledger, only the routing row it closes again', async () => {
    const calls: string[] = [];
    const store = new Proxy({} as MatchStore, {
      get: (_, name) =>
        name === 'machineId'
          ? 'test'
          : () => {
              calls.push(String(name));
              return Promise.resolve();
            },
    });
    MatchRoom.persistence = { store, health: new StorageHealth() };
    const track = vi.fn(() => Promise.resolve());
    MatchRoom.analytics = { track, inviteFirstRoll: track } as unknown as NonNullable<
      typeof MatchRoom.analytics
    >;
    const ledger = { load: vi.fn(() => Promise.resolve(new Map())), save: vi.fn() };
    MatchRoom.ledger = ledger;
    const { room, inbox } = await open({ challenge: 'build' });
    await first(inbox, 'state');
    room.send('action', { clientActionId: randomUUID(), seatId: 0, action: { type: 'ROLL' } });
    await vi.waitFor(() => {
      expect(inbox.filter((m) => m.type === 'state').length).toBeGreaterThan(1);
    });
    await room.leave();
    await vi.waitFor(() => {
      expect(calls).toEqual(['createWaiting', 'abandon']);
    });
    expect(track).not.toHaveBeenCalled();
    expect(ledger.load).not.toHaveBeenCalled();
    expect(ledger.save).not.toHaveBeenCalled();
  });

  it('a finished challenge opens no rematch vote', async () => {
    const { room, inbox } = await open({ challenge: 'duel' });
    await first(inbox, 'state');
    room.send('action', { clientActionId: randomUUID(), seatId: 0, action: { type: 'FORFEIT' } });
    await vi.waitFor(() => {
      expect(inbox.some((m) => m.type === 'state' && m.state.status === 'finished')).toBe(true);
    });
    expect(inbox.some((m) => m.type === 'rematch')).toBe(false);
    await room.leave();
  });

  it('refuses an unknown challenge and one mixed with the first game', async () => {
    await expect(open({ challenge: 'nope' })).rejects.toMatchObject({ code: 400 });
    await expect(open({ challenge: 'group', preset: 'firstGame' })).rejects.toMatchObject({
      code: 400,
    });
  });
});

it('a restart closes it as it closes a waiting room: there is nothing to come back to', async () => {
  const { room, inbox } = await open({ challenge: 'group' });
  await first(inbox, 'state');
  const closed = new Promise<number>((r) => room.onLeave.once((code: number) => r(code)));
  await (matchMaker.getLocalRoomById(room.roomId) as MatchRoom | undefined)?.prepareShutdown();
  expect(await closed).toBe(ROOM_EXPIRED_CLOSE_CODE);
  expect(inbox.some((m) => m.type === 'notice' && m.notice.kind === 'serverMoving')).toBe(true);
});

it('the match maker keeps no challenge room behind', async () => {
  await vi.waitFor(async () => {
    expect(await matchMaker.query({ name: MATCH_ROOM })).toHaveLength(0);
  });
});
