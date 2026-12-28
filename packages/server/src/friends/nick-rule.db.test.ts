/** Spec §25 З514 on Postgres: the rule a replaced nick broke is kept with the decision and told to the player. */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { moderationLog, users } from '../db/schema.ts';
import { decisionsAbout, nickReplacement, resetNick, NICK_RULES } from './moderation.ts';

const SCRIPT = fileURLToPath(new URL('../../scripts/moderation.ts', import.meta.url));
const NOW = new Date('2027-04-01T10:00:00Z');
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
  await h.db.insert(users).values({ id, name: 'p', email: `${id}@example.invalid`, nick: 'p' });
  return id;
}

it('every rule is stored on the reset only, and the newest reset is the one told', async () => {
  const target = await user();
  for (const [i, rule] of NICK_RULES.entries()) {
    const now = new Date(NOW.getTime() + i * 1000);
    await resetNick(h.db, target, 'uk', { actor: 'op', reason: 'x', rule, now }, 7);
    expect(await nickReplacement(h.db, target, now)).toEqual({ at: now, rule });
  }
  const rows = await h.db.select().from(moderationLog).where(eq(moderationLog.targetUser, target));
  expect(rows.filter((r) => r.action === 'lock-nick').every((r) => r.rule === null)).toBe(true);
});

it('a decision without a rule (before D774) has the general reason', async () => {
  const target = await user();
  await resetNick(h.db, target, 'uk', { actor: 'op', reason: 'x', now: NOW });
  expect((await nickReplacement(h.db, target, NOW))?.rule).toBe('other');
});

it('the CLI keeps the named rule and refuses a mistyped one without touching the nick', async () => {
  const target = await user();
  const cli = (rule: string) =>
    promisify(execFile)(process.execPath, [SCRIPT, 'reset-nick', target, 'x', '--rule', rule]);
  await expect(cli('insults')).rejects.toThrow();
  expect(await nickReplacement(h.db, target, new Date())).toBeNull();
  await cli('insult');
  expect((await decisionsAbout(h.db, target)).find((r) => r.action === 'reset-nick')?.rule).toBe(
    'insult',
  );
  expect((await nickReplacement(h.db, target, new Date(Date.now() + 1000)))?.rule).toBe('insult');
});
