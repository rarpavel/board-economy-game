/**
 * Entry point: `pnpm --filter @rollisle/server start` (PORT, default 2567). With DATABASE_URL every match is saved
 * (#63) and survives a restart (#64): migrations run, live matches of this machine are rebuilt before the server
 * listens, leases are renewed, and SIGTERM hands every match over. Without it (local play, e2e) matches live in
 * memory only.
 */
import { connect } from './db/client.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth } from './persistence.ts';
import { restoreMatches, shutdown, startLeaseRenewal } from './recovery.ts';
import { createGameServer } from './server.ts';

/** How often the process checks that the storage answers (D91: no new matches while it does not). */
const HEALTH_CHECK_MS = 5000;

const port = Number(process.env['PORT'] ?? 2567);
// #65: the kill -9 test runs room time faster; never in production.
const scale = Number(process.env['ROOM_TIME_SCALE'] ?? '1');
if (scale !== 1) {
  if (process.env['NODE_ENV'] === 'production' || !(scale > 0 && scale <= 1)) {
    throw new Error('ROOM_TIME_SCALE is a test knob: 0 < scale <= 1, not in production');
  }
  const t0 = Date.now();
  MatchRoom.now = () => t0 + Math.floor((Date.now() - t0) / scale);
  MatchRoom.timeScale = scale;
}
const machineId = process.env['FLY_MACHINE_ID'] ?? 'local';
const databaseUrl = process.env['DATABASE_URL'];
const server = createGameServer();
let db: ReturnType<typeof connect> | null = null;
let stopLeases: (() => void) | undefined;
// Installed before the restore, so a signal during boot still hands over what was claimed.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    void shutdown(server, {
      db: db?.db ?? null,
      machineId,
      ...(stopLeases === undefined ? {} : { stopLeases }),
    });
  });
}
if (databaseUrl !== undefined && databaseUrl !== '') {
  db = connect(databaseUrl);
  await migrateDb(db.db);
  const store = new PgMatchStore(db.db, machineId, process.env['SERVER_BUILD'] ?? 'dev');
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
  // Renewal starts before the restore: a long boot must not let the first claimed leases run out.
  stopLeases = startLeaseRenewal(db.db, machineId);
  // ADR 0006 §4: rebuild before taking traffic, so a rejoin never finds «room not found».
  const report = await restoreMatches(db.db, machineId);
  console.log(
    `restored ${report.restored.length} matches in ${report.ms} ms` +
      (report.abandoned.length > 0 ? `, abandoned ${report.abandoned.length}` : '') +
      (report.failed.length > 0 ? `, failed ${report.failed.length}` : ''),
  );
} else {
  console.warn('DATABASE_URL is not set: matches are kept in memory only');
}
await server.listen(port);
console.log(`rollisle server listening on ${port}`);
