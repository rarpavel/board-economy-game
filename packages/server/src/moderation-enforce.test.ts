/**
 * Safety audit r1 H2 (D313): moderation decisions hold. A suspended account joins no room; a locked nick refuses a
 * typed nick (a generated one is still fine) instead of letting the player type the old nick back at once.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GameAuth } from './auth/auth.ts';
import { isSuspended } from './auth/auth.ts';
import { handleNick } from './auth/nick-edit.ts';
import { handleInvites } from './invites/http.ts';
import type { Db } from './db/client.ts';
import { MatchRoom } from './match-room.ts';

const LATER = new Date(Date.now() + 7 * 86_400_000);
const EARLIER = new Date(Date.now() - 60_000);

function fakeAuth(user: Record<string, unknown>, update = vi.fn()): GameAuth {
  return {
    api: {
      getSession: async () => ({
        user: { id: 'u1', nick: 'Лис 0001', finishedMatches: 0, ...user },
      }),
    },
    $context: Promise.resolve({ internalAdapter: { updateUser: update } }),
  } as unknown as GameAuth;
}

describe('D313: suspension', () => {
  it('is in force until its time', () => {
    expect(isSuspended({ suspendedUntil: LATER }, new Date())).toBe(true);
    expect(isSuspended({ suspendedUntil: EARLIER }, new Date())).toBe(false);
    expect(isSuspended({ suspendedUntil: null }, new Date())).toBe(false);
  });

  it('a suspended account is refused at the door of a room with 403 «suspended»; an ended one gets in', async () => {
    const before = MatchRoom.auth;
    try {
      MatchRoom.auth = fakeAuth({ suspendedUntil: LATER });
      const create = { protocolVersion: PROTOCOL_VERSION, seats: 4 };
      await expect(MatchRoom.onAuth('tok', create)).rejects.toMatchObject({
        code: 403,
        message: 'suspended',
      });
      MatchRoom.auth = fakeAuth({ suspendedUntil: EARLIER });
      await expect(MatchRoom.onAuth('tok', create)).resolves.toMatchObject({ userId: 'u1' });
    } finally {
      MatchRoom.auth = before;
    }
  });
  it('the seat a suspended player already holds is not taken: a rejoin with its seat token gets in', async () => {
    const before = MatchRoom.auth;
    try {
      MatchRoom.auth = fakeAuth({ suspendedUntil: LATER });
      const rejoin = {
        protocolVersion: PROTOCOL_VERSION,
        matchId: '00000000-0000-4000-8000-000000000001',
        seatToken: 'seat-token',
      };
      await expect(MatchRoom.onAuth('tok', rejoin)).resolves.toMatchObject({ userId: 'u1' });
    } finally {
      MatchRoom.auth = before;
    }
  });

  it('a suspended account creates no invite link', async () => {
    const auth = fakeAuth({ suspendedUntil: LATER });
    const server = createServer(
      (req, res) =>
        void handleInvites(
          { auth, db: {} as Db, limits: null, rooms: { byId: () => null, byCode: () => null } },
          req,
          res,
        ),
    );
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const r = await fetch(
        `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/invites`,
        {
          method: 'POST',
          headers: { authorization: 'Bearer t' },
          body: JSON.stringify({ roomId: 'r1', kind: 'link' }),
        },
      );
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: 'suspended' });
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});

describe('D313: nick lock', () => {
  let server: Server;
  let base = '';
  let auth: GameAuth = fakeAuth({});
  beforeAll(async () => {
    server = createServer((req, res) => void handleNick(auth, null, req, res));
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise((r) => server.close(r));
  });
  const post = (body: unknown) =>
    fetch(`${base}/api/profile/nick`, {
      method: 'POST',
      headers: { authorization: 'Bearer t' },
      body: JSON.stringify(body),
    });

  it('a typed nick is refused while locked; a reroll still works; after the lock a typed nick is set', async () => {
    const update = vi.fn();
    auth = fakeAuth({ nickLockedUntil: LATER }, update);
    const typed = await post({ nick: 'Старий нік' });
    expect(typed.status).toBe(403);
    expect(await typed.json()).toEqual({ error: 'locked', until: LATER.toISOString() });
    expect(update).not.toHaveBeenCalled();
    expect((await post({ reroll: true })).status).toBe(200);
    expect(update).toHaveBeenCalledTimes(1);
    auth = fakeAuth({ nickLockedUntil: EARLIER }, update);
    expect((await post({ nick: 'Новий нік' })).status).toBe(200);
  });
});
