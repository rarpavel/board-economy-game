/**
 * Code security audit r3 L4 (D436) on Postgres: a sender's limits hold under parallel requests to different people,
 * and two people asking each other at once neither deadlock nor both open a request.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { codeOf, FRESH_GUEST_REQUESTS, sendRequest } from './friends.ts';

const T0 = new Date();
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl(), 20);
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(guest = false, createdAt = new Date(T0.getTime() - 3 * 86_400_000)) {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: guest,
    createdAt,
  });
  return id;
}

it('a fresh guest sending to many people at once stops at its limit', async () => {
  const guest = await user(true, T0);
  const codes = await Promise.all(
    Array.from(
      { length: FRESH_GUEST_REQUESTS + 6 },
      async () => (await codeOf(h.db, await user())).code,
    ),
  );
  const answers = await Promise.all(
    codes.map((code) => sendRequest(h.db, guest, { source: 'code', code }, T0)),
  );
  expect(answers.filter((a) => 'ok' in a)).toHaveLength(FRESH_GUEST_REQUESTS);
});

it('two players asking each other at once: no deadlock, one friendship or one request', async () => {
  const a = await user();
  const b = await user();
  const [ca, cb] = [(await codeOf(h.db, a)).code, (await codeOf(h.db, b)).code];
  const answers = await Promise.all([
    sendRequest(h.db, a, { source: 'code', code: cb }, T0),
    sendRequest(h.db, b, { source: 'code', code: ca }, T0),
  ]);
  expect(answers.every((x) => 'ok' in x)).toBe(true);
  expect(answers.map((x) => ('ok' in x ? x.ok : x.refused)).sort()).toEqual(['accepted', 'sent']);
});
