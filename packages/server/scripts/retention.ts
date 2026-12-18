/**
 * Retention dry run (#122 decision 5): prints what the daily run would delete now, per rule, and deletes nothing.
 * `DATABASE_URL=… pnpm --filter @rollisle/server retention --dry-run`. The real run belongs to the server process
 * (packages/server/src/retention/runner.ts), so this script refuses to run without `--dry-run`.
 */
import { connect, databaseUrl } from '../src/db/client.ts';
import { retentionDryRun } from '../src/retention/runner.ts';

if (!process.argv.includes('--dry-run')) {
  console.error('usage: retention --dry-run (the server runs the real deletion daily)');
  process.exit(2);
}
const h = connect(databaseUrl(), 1);
try {
  for (const r of await retentionDryRun(h.db)) {
    const blocked = r.blocked === undefined ? '' : `, ${r.blocked} matches wait for their summary`;
    console.log(`${r.name}: ${r.count} rows${blocked}`);
  }
  console.log('dry run: nothing deleted');
} finally {
  await h.close();
}
