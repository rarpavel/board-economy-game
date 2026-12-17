/**
 * Entry point: `pnpm --filter @rollisle/server start` (PORT, default 2567). With DATABASE_URL every match is saved
 * (#63): migrations run first, then the room writes its journal behind each action. Without it (local play, e2e)
 * matches live in memory only. Guests (#69): Better Auth on /api/auth, users in the same database (in memory without
 * it); BETTER_AUTH_SECRET, WEB_ORIGIN and BETTER_AUTH_URL come only from the environment (.env.example).
 */
import { randomBytes } from 'node:crypto';
import { createAuth } from './auth/auth.ts';
import { startGuestCleanup } from './auth/guest-cleanup.ts';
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
const hasDatabase = databaseUrl !== undefined && databaseUrl !== '';
let db: ReturnType<typeof connect> | null = null;
const env = (name: string): string | null => {
  const v = process.env[name];
  return v === undefined || v === '' ? null : v;
};
let secret = env('BETTER_AUTH_SECRET');
if (secret === null) {
  // Stored guests need a stable secret; in-memory guests die with the process, so a fresh one is enough.
  if (hasDatabase) throw new Error('BETTER_AUTH_SECRET is not set');
  console.warn('BETTER_AUTH_SECRET is not set: guests last until this process stops');
  secret = randomBytes(32).toString('base64url');
}
if (hasDatabase) {
  db = connect(databaseUrl);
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
  startGuestCleanup(db.db);
} else {
  console.warn('DATABASE_URL is not set: matches are kept in memory only');
}
const webOrigin = env('WEB_ORIGIN');
const auth = createAuth({ secret, db: db?.db ?? null, webOrigin, baseURL: env('BETTER_AUTH_URL') });
await createGameServer({ auth, webOrigin }).listen(port);
console.log(`rollisle server listening on ${port}`);
