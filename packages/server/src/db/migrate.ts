/** Applies the SQL migrations in packages/server/migrations (`pnpm --filter @rollisle/server db:migrate`, #62). */
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { connect, databaseUrl, type Db } from './client.ts';

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../migrations', import.meta.url));

export async function migrateDb(db: Db): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const h = connect(databaseUrl(), 1);
  try {
    await migrateDb(h.db);
    console.log('migrations applied');
  } finally {
    await h.close();
  }
}
