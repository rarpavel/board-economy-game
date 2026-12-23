/**
 * #99 part 2 «Покликати друга» in a live room (decisions 4–5; D19, D65): a friend opens a `call_friend` invite and
 * plays the bot's seat. Over a real Colyseus server, without accounts (the seat is bound by its token) and with the
 * invite store faked.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import type { SeatId } from '@rollisle/engine';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { MatchRoom, callFriendWindowOpen } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 37_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'presence', 'timers', 'notice', 'rejected'];

/** Invite id → { match, seat }; a claim uses it up. */
const invites = new Map<string, { matchId: string; seat: number }>();

let server: Server;
beforeAll(async () => {
  server = createGameServer();
  await server.listen(PORT);
  MatchRoom.invites = {
    claim: async (id, matchId) => {
      const i = invites.get(id);
      if (i === undefined || i.matchId !== matchId) return null;
      invites.delete(id);
      return i.seat;
    },
  };
});
afterAll(async () => {
  MatchRoom.invites = null;
  await server.gracefullyShutdown(false);
});
const open: Room[] = [];
afterEach(async () => {
  for (const r of open.splice(0)) await r.leave().catch(() => undefined);
});

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  open.push(room);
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

interface Internals {
  readonly solo: unknown;
  readonly bots: { nextWake(): number | null } | null;
  readonly match: {
    readonly state: { readonly settings: { readonly matchLimitMin: number } };
  } | null;
  readonly timers: { readonly clockMs: number } | null;
}

/** A started solo match of 3 seats (1 person, 2 bots). */
async function soloMatch(): Promise<{ host: Player; room: MatchRoom; bots: SeatId[] }> {
  const host = track(
    await new Client(ENDPOINT).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
  );
  await until(() => last(host, 'lobby'), 'lobby');
  host.room.send('host', { type: 'start' });
  const presence = await until(() => last(host, 'presence'), 'presence');
  const room = matchMaker.getLocalRoomById(host.room.roomId) as unknown as MatchRoom;
  return {
    host,
    room,
    bots: presence.seats.filter((x) => x.control === 'bot').map((x) => x.seat),
  };
}

function joinByInvite(matchId: string, invite: string): Promise<Room> {
  return new Client(ENDPOINT).joinById(matchId, {
    protocolVersion: PROTOCOL_VERSION,
    matchId,
    invite,
  });
}

describe('«Покликати друга» in the room (#99 decisions 4–5)', () => {
  it('the friend takes the bot seat: joined, welcome at that seat, calledIn, a person for everyone', async () => {
    const { host, room, bots } = await soloMatch();
    const seat = bots[0];
    if (seat === undefined) throw new Error('no bot seat');
    expect(room.canCallFriend(seat)).toBe(true);
    expect(room.callFriendTable).toEqual({ taken: 1, seats: 3 });
    invites.set('Friend0001', { matchId: room.roomId, seat });

    const friend = track(await joinByInvite(room.roomId, 'Friend0001'));
    const joined = await until(() => last(friend, 'joined'), 'joined');
    expect(joined.seatToken.length).toBeGreaterThan(20);
    const welcome = await until(() => last(friend, 'welcome'), 'welcome');
    expect(welcome.seat).toBe(seat);
    const notice = await until(
      () => friend.inbox.find((m) => m.type === 'notice' && m.notice.kind === 'calledIn'),
      'calledIn',
    );
    expect(notice).toMatchObject({ notice: { kind: 'calledIn', turns: 2 } });
    await until(
      () =>
        last(host, 'presence')?.seats.find((x) => x.seat === seat)?.control === 'human'
          ? true
          : undefined,
      'host sees a person at the seat',
    );
    // The host never hears the calledIn notice; no invite id or user reaches anyone's messages.
    expect(host.inbox.some((m) => m.type === 'notice' && m.notice.kind === 'calledIn')).toBe(false);
    expect(JSON.stringify(host.inbox)).not.toContain('Friend0001');

    // The seat is a person's now: no more friend calls to it, the solo pause model is gone.
    expect(room.canCallFriend(seat)).toBe(false);
    expect((room as unknown as Internals).solo).toBeNull();
    expect(room.callFriendTable).toEqual({ taken: 2, seats: 3 });
  });

  it('a used, unknown or another match’s invite is refused; a used one does not move the seat again', async () => {
    const { room, bots } = await soloMatch();
    const seat = bots[0];
    if (seat === undefined) throw new Error('no bot seat');
    invites.set('Friend0002', { matchId: room.roomId, seat });
    track(await joinByInvite(room.roomId, 'Friend0002'));
    await expect(joinByInvite(room.roomId, 'Friend0002')).rejects.toThrow(/invite unavailable/);
    await expect(joinByInvite(room.roomId, 'Nobody0000')).rejects.toThrow(/invite unavailable/);
    invites.set('Friend0003', { matchId: 'another', seat: bots[1] ?? 0 });
    await expect(joinByInvite(room.roomId, 'Friend0003')).rejects.toThrow(/invite unavailable/);
    // A second invite to the seat the first friend already took.
    invites.set('Friend0004', { matchId: room.roomId, seat });
    await expect(joinByInvite(room.roomId, 'Friend0004')).rejects.toThrow(/invite unavailable/);
  });

  it('from half of the match clock the room refuses the call (D19 ✎ З35)', async () => {
    const { room, bots } = await soloMatch();
    const seat = bots[1];
    if (seat === undefined) throw new Error('no bot seat');
    const { match, timers } = room as unknown as Internals;
    if (match === null || timers === null) throw new Error('no match or timers');
    const limitMs = match.state.settings.matchLimitMin * 60_000;
    // Just under half: still open.
    Object.defineProperty(timers, 'clockMs', { configurable: true, value: limitMs / 2 - 1 });
    try {
      expect(room.canCallFriend(seat)).toBe(true);
      Object.defineProperty(timers, 'clockMs', { configurable: true, value: limitMs / 2 });
      expect(room.canCallFriend(seat)).toBe(false);
      expect(room.callFriendTable).toBeNull();
      invites.set('Friend0005', { matchId: room.roomId, seat });
      await expect(joinByInvite(room.roomId, 'Friend0005')).rejects.toThrow(/invite unavailable/);
    } finally {
      Reflect.deleteProperty(timers, 'clockMs');
    }
  });

  it('the window is the first half of the limit (10:00 of 20, 20:00 of 40)', () => {
    expect(callFriendWindowOpen(0, 20 * 60_000)).toBe(true);
    expect(callFriendWindowOpen(10 * 60_000 - 1, 20 * 60_000)).toBe(true);
    expect(callFriendWindowOpen(10 * 60_000, 20 * 60_000)).toBe(false);
    expect(callFriendWindowOpen(19 * 60_000, 40 * 60_000)).toBe(true);
    expect(callFriendWindowOpen(20 * 60_000, 40 * 60_000)).toBe(false);
  });

  it('the friend rejoins by the seat token; a human seat is never callable', async () => {
    const { host, room, bots } = await soloMatch();
    const seat = bots[0];
    if (seat === undefined) throw new Error('no bot seat');
    const hostSeat = last(host, 'welcome')?.seat ?? null;
    if (hostSeat === null) throw new Error('no host seat');
    expect(room.canCallFriend(hostSeat)).toBe(false);
    invites.set('Friend0006', { matchId: room.roomId, seat });
    const friend = track(await joinByInvite(room.roomId, 'Friend0006'));
    const { seatToken } = await until(() => last(friend, 'joined'), 'joined');
    await friend.room.leave();
    const back = track(
      await new Client(ENDPOINT).joinById(room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: room.roomId,
        seatToken,
      }),
    );
    const welcome = await until(() => last(back, 'welcome'), 'welcome again');
    expect(welcome.seat).toBe(seat);
  });
});
