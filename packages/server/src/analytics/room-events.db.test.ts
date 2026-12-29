/** #100 on Postgres: invite_first_roll carries the pid of whoever created the invite; unknown invites write nothing. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { EventName } from '@rollisle/protocol';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { createInvite } from '../invites/invites.ts';
import { setConsent, type Analytics } from './analytics.ts';
import { roomAnalytics } from './room-events.ts';

let h: DbHandle;
const tracked: { userId: string; name: EventName; props: unknown }[] = [];
const recorder: Analytics = {
  track: (userId, name, props) => {
    tracked.push({ userId, name, props });
    return Promise.resolve();
  },
  pid: (userId) => `pid-of-${userId}`,
};

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p' });
  return id;
}

describe('room analytics (#100)', () => {
  it('invite_first_roll: the inviter is the invite’s creator, as a pid', async () => {
    const host = await user();
    // З824: an inviter is named only if they agreed to statistics too.
    await setConsent(h.db, host, true, new Date());
    const friend = await user();
    const id = await createInvite(h.db, {
      kind: 'call_friend',
      roomId: randomUUID(),
      createdBy: host,
      expiresAt: new Date(Date.now() + 60_000),
      seat: 2,
    });
    const room = roomAnalytics(h.db, recorder);
    room.inviteFirstRoll(friend, id);
    room.inviteFirstRoll(friend, 'Unknown123');
    await vi.waitFor(() => expect(tracked).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(tracked).toEqual([
      {
        userId: friend,
        name: 'invite_first_roll',
        props: { invite_id: id, inviter_pid: `pid-of-${host}` },
      },
    ]);
  });
});
