/**
 * Entry point: `pnpm --filter @rollisle/server start` (PORT, default 2567). With DATABASE_URL every match is saved
 * (#63): migrations run first, then the room writes its journal behind each action. Without it (local play, e2e)
 * matches live in memory only.
 */
import { connect } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth } from './persistence.ts';
import { createGameServer } from './server.ts';

/** How often the process checks that the storage answers (D91: no new matches while it does not). */
const HEALTH_CHECK_MS = 5000;

const port = Number(process.env['PORT'] ?? 2567);
const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl !== undefined && databaseUrl !== '') {
  const db = connect(databaseUrl);
  await migrateDb(db.db);
  const store = new PgMatchStore(
    db.db,
    process.env['FLY_MACHINE_ID'] ?? 'local',
    process.env['SERVER_BUILD'] ?? 'dev',
  );
  const health = new StorageHealth();
  MatchRoom.persistence = { store, health };
  setInterval(() => {
    store.ping().then(
      () => {
        health.healthy = true;
      },
      (e: unknown) => {
        if (health.healthy) console.error('storage health check failed', (e as Error).message);
        health.healthy = false;
      },
    );
  }, HEALTH_CHECK_MS).unref();
} else {
  console.warn('DATABASE_URL is not set: matches are kept in memory only');
}
await createGameServer().listen(port);
console.log(`rollisle server listening on ${port}`);
