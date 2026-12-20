/**
 * #237 (spec 129 decision 7, D208): a member in a web checkout holds the host's start up to 2 min. The start goes
 * ahead when the checkout closes; at 2 min a member still paying loses the slot and the match starts without them.
 */
import { randomUUID } from 'node:crypto';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PAYING_RELEASED_CLOSE_CODE, PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';
import { CHECKOUT_HOLD_MS, CHECKOUTS, CheckoutRegistry } from './shop/checkout-registry.ts';

type Msg = ServerMessage;
const PORT = 41_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'paying', 'rejected', 'notice'];

let server: Server;
let auth: GameAuth;
let registry: CheckoutRegistry;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.reconnectWindowSec = 1;
  MatchRoom.botDelayMs = 10;
  registry = new CheckoutRegistry();
  MatchRoom.checkouts = registry;
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.botDelayMs = BOT_DELAY_MS;
  MatchRoom.checkouts = CHECKOUTS;
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly token: string;
  readonly room: Room;
  readonly inbox: Msg[];
  readonly closed: Promise<number>;
}

async function guestUser(): Promise<{ token: string; id: string }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { token: body.token, id: body.user.id };
}

function client(token: string): Client {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  return c;
}

function track(token: string, room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  const closed = new Promise<number>((r) => room.onLeave.once((code: number) => r(code)));
  return { token, room, inbox, closed };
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

/** A waiting room of 3 seats with the host and one member (who may pay). */
async function lobbyOfTwo(): Promise<{ host: Player; member: Player; memberId: string }> {
  const h = await guestUser();
  const m = await guestUser();
  const host = track(
    h.token,
    await client(h.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
  );
  const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
  const member = track(
    m.token,
    await client(m.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  await until(() => (last(host, 'lobby')?.members.length === 2 ? true : undefined), 'member in');
  // The member's own lobby can come after the host's.
  await until(() => last(member, 'lobby'), 'member lobby');
  return { host, member, memberId: m.id };
}

const memberSlot = (p: Player): number => {
  const l = last(p, 'lobby');
  if (l === undefined) throw new Error('no lobby');
  return l.you;
};

describe('room start hold while a member pays (#237 decision 7)', () => {
  it('the lobby shows who pays; the start waits and goes ahead when the checkout closes', async () => {
    const { host, member, memberId } = await lobbyOfTwo();
    const slot = memberSlot(member);
    const checkoutId = randomUUID();
    registry.opened(checkoutId, memberId, Date.now());
    const marked = await until(() => {
      const p = last(host, 'paying');
      return p?.slots.includes(slot) === true ? p : undefined;
    }, 'paying mark');
    expect(marked.startInMs).toBeNull();
    host.room.send('host', { type: 'start' });
    const held = await until(() => {
      const p = last(host, 'paying');
      return p?.startInMs != null ? p : undefined;
    }, 'held start');
    expect(held.startInMs).toBeGreaterThan(CHECKOUT_HOLD_MS - 5_000);
    expect(held.startInMs).toBeLessThanOrEqual(CHECKOUT_HOLD_MS);
    await new Promise((r) => setTimeout(r, 100));
    expect(last(host, 'welcome')).toBeUndefined();
    registry.closed(checkoutId);
    expect((await until(() => last(member, 'welcome'), 'member welcome')).seat).not.toBeNull();
    expect((await until(() => last(host, 'welcome'), 'host welcome')).seat).not.toBeNull();
    await host.room.leave();
    await member.room.leave();
  });

  it('at 2 min a member still paying loses the slot and the match starts without them', async () => {
    const { host, member, memberId } = await lobbyOfTwo();
    // The checkout began just under 2 min ago: the hold runs out in 300 ms, the checkout stays open.
    registry.opened(randomUUID(), memberId, Date.now() - CHECKOUT_HOLD_MS + 300);
    await until(() => last(host, 'paying'), 'paying mark');
    host.room.send('host', { type: 'start' });
    expect(await member.closed).toBe(PAYING_RELEASED_CLOSE_CODE);
    const welcome = await until(() => last(host, 'welcome'), 'host welcome');
    expect(welcome.seat).not.toBeNull();
    const st = await until(() => last(host, 'state'), 'state');
    // One person and two bots.
    expect(st.state.seats).toHaveLength(3);
    await host.room.leave();
  });

  it('an old open checkout does not hold the start and is not shown', async () => {
    const { host, member, memberId } = await lobbyOfTwo();
    registry.opened(randomUUID(), memberId, Date.now() - CHECKOUT_HOLD_MS - 1_000);
    host.room.send('host', { type: 'start' });
    expect((await until(() => last(member, 'welcome'), 'member welcome')).seat).not.toBeNull();
    expect(last(host, 'paying')).toBeUndefined();
    await host.room.leave();
    await member.room.leave();
  });

  it('a holder whose checkout closes is not released for an older abandoned one', async () => {
    const { host, member, memberId } = await lobbyOfTwo();
    registry.opened(randomUUID(), memberId, Date.now() - CHECKOUT_HOLD_MS - 5_000);
    const young = randomUUID();
    registry.opened(young, memberId, Date.now());
    await until(() => last(host, 'paying'), 'paying mark');
    host.room.send('host', { type: 'start' });
    await until(() => (last(host, 'paying')?.startInMs != null ? true : undefined), 'held');
    registry.closed(young);
    expect((await until(() => last(member, 'welcome'), 'member welcome')).seat).not.toBeNull();
    await host.room.leave();
    await member.room.leave();
  });

  it('the host leaving during a hold drops it: the new host has not pressed start', async () => {
    const { host, member, memberId } = await lobbyOfTwo();
    registry.opened(randomUUID(), memberId, Date.now());
    await until(() => last(host, 'paying'), 'paying mark');
    host.room.send('host', { type: 'start' });
    await until(() => (last(host, 'paying')?.startInMs != null ? true : undefined), 'held');
    await host.room.leave();
    const dropped = await until(() => {
      const p = last(member, 'paying');
      return p !== undefined && p.startInMs === null ? p : undefined;
    }, 'hold dropped');
    expect(dropped.slots).toEqual([memberSlot(member)]);
    await new Promise((r) => setTimeout(r, 100));
    expect(last(member, 'welcome')).toBeUndefined();
    await member.room.leave();
  });

  it('the wait ends 2 min after the press even if the member keeps opening checkouts', async () => {
    const { host, member, memberId } = await lobbyOfTwo();
    const realNow = MatchRoom.now;
    let shift = 0;
    MatchRoom.now = () => Date.now() + shift;
    try {
      registry.opened(randomUUID(), memberId, MatchRoom.now());
      await until(() => last(host, 'paying'), 'paying mark');
      host.room.send('host', { type: 'start' });
      await until(() => (last(host, 'paying')?.startInMs != null ? true : undefined), 'held');
      // 1:50 later a new checkout; the press was 1:50 ago, so the wait has 10 s left, not 2 min.
      shift = CHECKOUT_HOLD_MS - 10_000;
      registry.opened(randomUUID(), memberId, MatchRoom.now());
      const p = await until(() => {
        const m = last(host, 'paying');
        return m?.startInMs != null && m.startInMs <= 10_000 ? m : undefined;
      }, 'capped wait');
      expect(p.startInMs).toBeGreaterThan(0);
    } finally {
      MatchRoom.now = realNow;
    }
    await host.room.leave();
    await member.room.leave();
  });

  it('only the host starts: a member start is refused, also while held', async () => {
    const { host, member, memberId } = await lobbyOfTwo();
    const checkoutId = randomUUID();
    registry.opened(checkoutId, memberId, Date.now());
    member.room.send('host', { type: 'start' });
    expect((await until(() => last(member, 'rejected'), 'rejected')).code).toBe('NOT_HOST');
    registry.closed(checkoutId);
    await host.room.leave();
    await member.room.leave();
  });
});
