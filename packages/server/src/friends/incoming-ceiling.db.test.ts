/**
 * Code security audit r2 L1 and safety audit r2 L2 (D354) on Postgres: the ceiling of open incoming requests holds
 * under parallel requests, and guests have their own, so a flood of new guests leaves room for real players.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { codeOf, incomingOf, MAX_OPEN_INCOMING, sendRequest } from './friends.ts';

const T0 = new Date();
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl(), 20);
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(guest = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: guest,
    // Older than a day: the fresh-guest limit is not what this test is about.
    createdAt: new Date(T0.getTime() - 3 * 86_400_000),
  });
  return id;
}

it('parallel requests from many senders stop at the ceiling', async () => {
  const me = await user();
  const { code } = await codeOf(h.db, me);
  const senders = await Promise.all(Array.from({ length: MAX_OPEN_INCOMING + 4 }, () => user()));
  const answers = await Promise.all(
    senders.map((s) => sendRequest(h.db, s, { source: 'code', code }, T0)),
  );
  expect(answers.filter((a) => 'ok' in a)).toHaveLength(MAX_OPEN_INCOMING);
  expect(await incomingOf(h.db, me, T0)).toHaveLength(MAX_OPEN_INCOMING);
});

it('guests filling their ceiling leave the accounts their own', async () => {
  const me = await user();
  const { code } = await codeOf(h.db, me);
  for (let i = 0; i < MAX_OPEN_INCOMING; i++)
    expect(await sendRequest(h.db, await user(true), { source: 'code', code }, T0)).toEqual({
      ok: 'sent',
    });
  expect(await sendRequest(h.db, await user(true), { source: 'code', code }, T0)).toEqual({
    refused: 'closed',
  });
  expect(await sendRequest(h.db, await user(), { source: 'code', code }, T0)).toEqual({
    ok: 'sent',
  });
});
