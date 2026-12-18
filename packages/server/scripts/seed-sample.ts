/**
 * Dry run of the backup round trip (#75): migrates an empty database and writes a few finished sample matches.
 * `DATABASE_URL=<scratch db> node packages/server/scripts/seed-sample.ts [count]`. Never point it at production.
 */
import { connect, databaseUrl } from '../src/db/client.ts';
import { migrateDb } from '../src/db/migrate.ts';
import { seedSampleMatches } from '../src/ops/sample-matches.ts';

const count = Number(process.argv[2] ?? '3');
if (!Number.isSafeInteger(count) || count < 1 || count > 50) throw new Error('count: 1..50');
const h = connect(databaseUrl(), 1);
try {
  await migrateDb(h.db);
  const ids = await seedSampleMatches(h.db, count);
  console.log(`seeded ${ids.length} finished sample matches`);
} finally {
  await h.close();
}
