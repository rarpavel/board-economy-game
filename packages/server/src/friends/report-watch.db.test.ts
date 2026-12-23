/** Safety audit r1 C1 (D311) on Postgres: open reports reach the alert channel once a day, without a nick or an id. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { reports, retentionState, users } from '../db/schema.ts';
import { metrics } from '../metrics.ts';
import { runRetention } from '../retention/runner.ts';
import { checkOpenReports } from './report-watch.ts';

const ops = vi.hoisted(() => ({ kinds: [] as string[] }));
vi.mock('../observability/sentry.ts', () => ({
  reportOps: (kind: string) => ops.kinds.push(kind),
  reportError: () => {},
}));

const NOW = new Date('2027-05-10T09:00:00Z');
const HOUR = 60 * 60_000;
let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  ops.kinds.length = 0;
  await h.db.delete(reports);
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: `p${id.slice(0, 4)}` });
  return id;
}

it('nothing open: no event, gauges at zero', async () => {
  const d = await checkOpenReports(h.db, NOW);
  expect(d).toEqual({ open: 0, oldestAt: null });
  expect(ops.kinds).toEqual([]);
  expect(metrics.reportsOpen.value).toBe(0);
});

it('open reports: one `reports.open` event, the count and the oldest age; closed ones do not count', async () => {
  const [a, b] = [await user(), await user()];
  const oldest = new Date(NOW.getTime() - 80 * HOUR);
  await h.db.insert(reports).values([
    { reporter: a, targetUser: b, targetNick: 'x', kind: 'nick', createdAt: oldest },
    { reporter: b, targetUser: a, targetNick: 'y', kind: 'nick', createdAt: NOW },
    {
      reporter: a,
      targetUser: b,
      targetNick: 'z',
      kind: 'nick',
      createdAt: new Date(NOW.getTime() - 500 * HOUR),
      status: 'dismissed',
      closedAt: NOW,
    },
  ]);
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const d = await checkOpenReports(h.db, NOW);
  expect(d.open).toBe(2);
  expect(d.oldestAt?.toISOString()).toBe(oldest.toISOString());
  expect(ops.kinds).toEqual(['reports.open']);
  expect(metrics.reportsOpen.value).toBe(2);
  expect(metrics.reportsOldestOpenMs.value).toBe(80 * HOUR);
  const line = String(log.mock.calls[0]?.[0]);
  expect(line).toContain('2 open');
  expect(line).toContain('past 72 h');
  // No nick and no id in what leaves the database.
  expect(line).not.toContain(a);
  expect(line).not.toContain(b);
  expect(line).not.toMatch(/\b[xy]\b/);
  log.mockRestore();
});

it('the daily retention run does the check', async () => {
  const [a, b] = [await user(), await user()];
  await h.db
    .insert(reports)
    .values({ reporter: a, targetUser: b, targetNick: 'x', kind: 'nick', createdAt: NOW });
  await h.db.delete(retentionState);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  expect(await runRetention(h.db, { clock: () => NOW, rules: [] })).not.toBeNull();
  expect(ops.kinds).toEqual(['reports.open']);
  vi.restoreAllMocks();
});
