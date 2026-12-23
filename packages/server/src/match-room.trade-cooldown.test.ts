/**
 * Tech-lead audit r1 M4: the room asks its TradeGate before an offer reaches the engine (D231, spec §7 «Життя
 * пропозиції»). trade-gate.test.ts covers the gate itself; this checks the wiring: after a rejection the same offer
 * again is refused with TRADE_COOLDOWN, through a real Colyseus server and two SDK clients.
 */
import { createServer } from 'node:net';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { MatchRoom } from './match-room.ts';
import { scriptedRng } from './random.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const MESSAGE_TYPES = ['joined', 'lobby', 'welcome', 'state', 'events', 'accepted', 'rejected'];

/** A port the OS has just given out, so the test needs no fixed range (tech-lead audit r1 M1). */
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

let server: Server;
let endpoint = '';
const rng = MatchRoom.rng;

beforeAll(async () => {
  // Every roll is 1 + 2 and the host moves first (as in the scripted e2e server): the mover lands on a free property.
  MatchRoom.rng = scriptedRng();
  const port = await freePort();
  endpoint = `http://127.0.0.1:${port}`;
  server = createGameServer();
  await server.listen(port);
});

afterAll(async () => {
  MatchRoom.rng = rng;
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of MESSAGE_TYPES)
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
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

function last<T extends Msg['type']>(p: Player, type: T): Extract<Msg, { type: T }> | undefined {
  for (let i = p.inbox.length - 1; i >= 0; i--) {
    const m = p.inbox[i];
    if (m?.type === type) return m as Extract<Msg, { type: T }>;
  }
  return undefined;
}

let n = 0;
const id = (): string => `6f1c2a7e-0000-4000-8000-${(++n).toString(16).padStart(12, '0')}`;

/** Sends an action and waits for its answer: 'accepted' or the rejection code. */
async function act(p: Player, seat: number, action: unknown): Promise<string> {
  const clientActionId = id();
  p.room.send('action', { clientActionId, seatId: seat, action });
  return until(
    () => {
      for (const m of p.inbox) {
        if (m.type === 'accepted' && m.clientActionId === clientActionId) return 'accepted';
        if (m.type === 'rejected' && m.clientActionId === clientActionId) return m.code;
      }
      return undefined;
    },
    `answer to ${JSON.stringify(action)}`,
  );
}

it('the same offer again right after its rejection is refused with TRADE_COOLDOWN', async () => {
  const a = track(
    await new Client(endpoint).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
  );
  const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
  const b = track(
    await new Client(endpoint).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
  a.room.send('host', { type: 'start' });
  const seatA = (await until(() => last(a, 'welcome'), 'welcome A')).seat;
  const seatB = (await until(() => last(b, 'welcome'), 'welcome B')).seat;
  if (seatA === null || seatB === null) throw new Error('no seats');

  // Both pick the first role offered; the match starts.
  for (const [p, seat] of [
    [a, seatA],
    [b, seatB],
  ] as const) {
    const role = (await until(() => last(p, 'state'), 'state')).state.rolePick?.offers[seat]?.[0];
    if (role === undefined) throw new Error('no role offer');
    expect(await act(p, seat, { type: 'PICK_ROLE', role })).toBe('accepted');
  }
  const playing = await until(
    () => (last(a, 'state')?.state.status === 'playing' ? last(a, 'state') : undefined),
    'playing',
  );
  // The mover rolls and buys where it lands; the other seat then offers cash at its price for it.
  const mover = playing.state.turn?.seat;
  const [owner, ownerSeat, buyer, buyerSeat] =
    mover === seatA ? [a, seatA, b, seatB] : [b, seatB, a, seatA];
  expect(await act(owner, ownerSeat, { type: 'ROLL' })).toBe('accepted');
  await until(
    () => (last(owner, 'state')?.state.turn?.phase === 'awaitBuy' ? true : undefined),
    'awaitBuy',
  );
  expect(await act(owner, ownerSeat, { type: 'BUY' })).toBe('accepted');
  const cell = await until(() => {
    const i = last(buyer, 'state')?.state.cells.findIndex((c) => c.owner === ownerSeat) ?? -1;
    return i >= 0 ? i : undefined;
  }, 'the bought cell');
  const config = (await until(() => last(buyer, 'welcome'), 'welcome')).config;
  const def = config.board[cell];
  const price =
    def?.kind === 'property' ? (config.groups[def.group]?.price ?? 0) : config.infra.price;
  const offer = {
    type: 'TRADE_OFFER',
    to: ownerSeat,
    give: { cash: price, cells: [], jailPass: 0 },
    get: { cash: 0, cells: [cell], jailPass: 0 },
  };
  expect(await act(buyer, buyerSeat, offer)).toBe('accepted');

  const offerId = await until(() => {
    const trades = last(owner, 'state')?.state.trades ?? {};
    return Object.values(trades).find((o) => o.from === buyerSeat && o.to === ownerSeat)?.id;
  }, 'the offer at the owner');
  expect(await act(owner, ownerSeat, { type: 'TRADE_REJECT', offerId })).toBe('accepted');

  expect(await act(buyer, buyerSeat, offer)).toBe('TRADE_COOLDOWN');
  await Promise.all([a.room.leave(), b.room.leave()]);
}, 30_000);
