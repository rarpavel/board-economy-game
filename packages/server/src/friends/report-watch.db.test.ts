/** Safety audit r1 C1 (D311) on Postgres: open reports reach the alert channel once a day, without a nick or an id. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { reports, retentionState, users } from '../db/schema.ts';
import { metrics } from '../metrics.ts';
import { runRetention } from '../retention/runner.ts';
import { checkOpenReports } from './report-watch.ts';

const ops = vi.hoisted(() => ({ kinds: [] as string[], errors: [] as string[], fail: false }));
vi.mock('../observability/sentry.ts', () => ({
  reportOps: (kind: string) => ops.kinds.push(kind),
  reportError: (where: string) => ops.errors.push(where),
}));
// Lets one test make the check fail inside the retention run.
vi.mock('./report-watch.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./report-watch.ts')>();
  return {
    ...real,
    checkOpenReports: (...a: Parameters<typeof real.checkOpenReports>) =>
      ops.fail ? Promise.reject(new Error('db down')) : real.checkOpenReports(...a),
  };
});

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
  ops.errors.length = 0;
  ops.fail = false;
  await h.db.delete(reports);
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: `p${id.slice(0, 4)}` });
  return id;
}

it('nothing open: no event, gauges back at zero', async () => {
  metrics.reportsOpen.set(5);
  metrics.reportsOldestOpenMs.set(1);
  const d = await checkOpenReports(h.db, NOW);
  expect(d).toEqual({ open: 0, oldestAt: null });
  expect(ops.kinds).toEqual([]);
  expect(metrics.reportsOpen.value).toBe(0);
  expect(metrics.reportsOldestOpenMs.value).toBe(0);
});

it('a report younger than 72 h is not marked late', async () => {
  const [a, b] = [await user(), await user()];
  await h.db.insert(reports).values({
    reporter: a,
    targetUser: b,
    targetNick: 'x',
    kind: 'nick',
    createdAt: new Date(NOW.getTime() - 71 * HOUR),
  });
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await checkOpenReports(h.db, NOW);
  const line = String(log.mock.calls[0]?.[0]);
  expect(line).toContain('1 open');
  expect(line).not.toContain('past 72 h');
  log.mockRestore();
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

it('a failing check does not break the retention run', async () => {
  await h.db.delete(retentionState);
  ops.fail = true;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const outcomes = await runRetention(h.db, { clock: () => NOW, rules: [] });
  expect(outcomes).toEqual([]);
  expect(ops.errors).toEqual(['reports-watch']);
  vi.restoreAllMocks();
});
