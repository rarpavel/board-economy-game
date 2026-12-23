/** friendships_order compares ids byte by byte, as `pair` in friends.ts does: mixed-case ids used to fail on accept. */
import { randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { friendRequests, users } from '../db/schema.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { areFriends, codeOf, decide, incomingOf, sendRequest } from './friends.ts';

const T0 = new Date('2027-03-01T12:00:00Z');

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(id: string, anonymous = false): Promise<string> {
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: anonymous,
  });
  return id;
}

async function befriend(a: string, b: string): Promise<void> {
  await sendRequest(h.db, a, { source: 'code', code: (await codeOf(h.db, b)).code }, T0);
  const [req] = (await incomingOf(h.db, b, T0)).filter((x) => x.fromUserId === a);
  if (req === undefined) throw new Error('no open request');
  expect(await decide(h.db, b, req.id, true, T0)).toBe(true);
}

describe('friendships order', () => {
  // 'L' < 'h' in bytes, but a linguistic collation (en_US) puts 'h' first.
  it.each([
    ['upper first', 'L', 'h'],
    ['lower first', 'h', 'L'],
  ])('accepting works when ids differ in case (%s)', async (_name, p, q) => {
    const tail = randomUUID().replaceAll('-', '');
    const a = await user(`${p}${tail}`);
    const b = await user(`${q}${tail}`);
    const sent = await sendRequest(
      h.db,
      a,
      { source: 'code', code: (await codeOf(h.db, b)).code },
      T0,
    );
    expect(sent).toEqual({ ok: 'sent' });
    const [req] = (await incomingOf(h.db, b, T0)).filter((x) => x.fromUserId === a);
    if (req === undefined) throw new Error('no open request');
    expect(await decide(h.db, b, req.id, true, T0)).toBe(true);
    expect(await areFriends(h.db, a, b)).toBe(true);
  });

  it('a guest merged into an account keeps a friend whose id differs in case', async () => {
    const tail = randomUUID().replaceAll('-', '');
    const account = await user(`L${tail}`);
    const guest = await user(`g${tail}`, true);
    const friend = await user(`h${tail}`);
    await befriend(guest, friend);
    // An open request from the account to the same friend is cancelled once they are friends through the guest.
    await sendRequest(
      h.db,
      account,
      { source: 'code', code: (await codeOf(h.db, friend)).code },
      T0,
    );
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect(await areFriends(h.db, account, friend)).toBe(true);
    const open = await h.db
      .select()
      .from(friendRequests)
      .where(and(eq(friendRequests.fromUser, account), isNull(friendRequests.decidedAt)));
    expect(open).toEqual([]);
  });
});
