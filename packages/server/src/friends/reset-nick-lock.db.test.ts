/**
 * Safety audit r2 M2 (D340) on Postgres: `moderation reset-nick` from the CLI locks typed nicks for 7 days unless
 * the operator gives `--lock`, so the player cannot type the same nick back with the next request.
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';

const run = promisify(execFile);
const SCRIPT = fileURLToPath(new URL('../../scripts/moderation.ts', import.meta.url));
const DAY = 86_400_000;
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'Образа' });
  return id;
}

async function lockedDays(id: string): Promise<number | null> {
  const [u] = await h.db
    .select({ until: users.nickLockedUntil })
    .from(users)
    .where(eq(users.id, id));
  return u?.until == null ? null : Math.round((u.until.getTime() - Date.now()) / DAY);
}

it('locks for 7 days by default; --lock 0 resets without a lock, --lock 30 for 30 days', async () => {
  const env = { ...process.env, DATABASE_URL: databaseUrl(), MODERATOR: 'test' };
  const a = await user();
  const out = await run(process.execPath, [SCRIPT, 'reset-nick', a, 'образа'], { env });
  expect(out.stdout).toContain('locked 7 days');
  expect(await lockedDays(a)).toBe(7);
  const b = await user();
  await run(process.execPath, [SCRIPT, 'reset-nick', b, 'помилка', '--lock', '0'], { env });
  expect(await lockedDays(b)).toBeNull();
  const c = await user();
  await run(process.execPath, [SCRIPT, 'reset-nick', c, 'повторно', '--lock', '30'], { env });
  expect(await lockedDays(c)).toBe(30);
  // A longer lock stays: the default 7 days does not shorten it.
  await run(process.execPath, [SCRIPT, 'reset-nick', c, 'ще раз'], { env });
  expect(await lockedDays(c)).toBe(30);
}, 60_000);
