/** #94 decision 3 on Postgres: minor_until is a `date` column written by the anonymous sign-in. */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { AUTH_BASE_PATH, createAuth } from './auth.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

it('stores minorUntil as the first of the month', async () => {
  const auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: h.db,
    webOrigin: null,
    rateLimit: false,
  });
  const year = new Date().getUTCFullYear() + 3;
  const res = await auth.handler(
    new Request(`http://localhost${AUTH_BASE_PATH}/sign-in/anonymous`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ minorUntil: `${year}-07-01` }),
    }),
  );
  expect(res.status).toBe(200);
  const { user } = (await res.json()) as { user: { id: string } };
  const rows = await h.db.execute<{ d: string }>(
    `select minor_until::text as d from users where id = '${user.id.replace(/'/g, '')}'`,
  );
  expect(rows.rows[0]?.d).toBe(`${year}-07-01`);
  const [row] = await h.db.select().from(users).where(eq(users.id, user.id));
  expect(row?.minorUntil).toBeInstanceOf(Date);
});
