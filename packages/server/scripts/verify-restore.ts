/**
 * Monthly restore test, last step (#75 decision 4): on the database just restored from the newest dump, applying
 * the migrations must change nothing, then `verifyRestore` must find no problem. Exit 1 otherwise.
 * `DATABASE_URL=<restored db> node packages/server/scripts/verify-restore.ts`
 * VERIFY_ALLOW_MIGRATIONS=1: newer migrations may apply (`rollisle-deploy restore` puts an older dump under the
 * running version); the dump must still carry its own migration history.
 * DUMP_TAKEN_AT=<ISO time>: with it the age of the last retention run is judged (a warning, never a failure).
 */
import { sql } from 'drizzle-orm';
import { connect, databaseUrl, type Db } from '../src/db/client.ts';
import { migrateDb } from '../src/db/migrate.ts';
import { readRetentionState, retentionEvidence } from '../src/ops/retention-evidence.ts';
import { verifyRestore } from '../src/ops/verify-restore.ts';

async function appliedMigrations(db: Db): Promise<number> {
  const t = await db.execute<{ t: string | null }>(
    sql`select to_regclass('drizzle.__drizzle_migrations')::text as t`,
  );
  if ((t.rows[0]?.t ?? null) === null) return 0;
  const r = await db.execute<{ n: number }>(
    sql`select count(*)::int as n from drizzle.__drizzle_migrations`,
  );
  return r.rows[0]?.n ?? 0;
}

const allowMigrations = process.env['VERIFY_ALLOW_MIGRATIONS'] === '1';
const h = connect(databaseUrl(), 1);
try {
  const before = await appliedMigrations(h.db);
  await migrateDb(h.db);
  const after = await appliedMigrations(h.db);
  const report = await verifyRestore(h.db);
  const problems = [...report.problems];
  if (before === 0) problems.unshift('the dump has no migration history');
  else if (after < before || (after !== before && !allowMigrations))
    problems.unshift(`migrations were not a no-op: ${before} → ${after}`);
  console.log(
    `restore check: ${report.matches} matches (${report.finished} finished), ${report.journalRows} journal rows, ` +
      `${report.users} users, ${report.replayed} replays compared, migrations ${before}`,
  );
  for (const p of problems) console.error(`problem: ${p}`);
  // After the check and never part of its result: `rollisle-deploy restore` stops on a failure of this script.
  try {
    const taken = new Date(process.env['DUMP_TAKEN_AT'] ?? '');
    const evidence = retentionEvidence(
      await readRetentionState(h.db),
      Number.isNaN(taken.getTime()) ? null : taken,
    );
    console.log(evidence.line);
    for (const w of evidence.warnings) console.log(`warning: ${w}`);
  } catch {
    console.log('warning: retention_state could not be read');
  }
  process.exitCode = problems.length === 0 ? 0 : 1;
} finally {
  await h.close();
}
