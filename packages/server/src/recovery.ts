/**
 * Match recovery after a restart (spec #64, D81; ADR 0006 §4): before the server listens, every live match this
 * machine owns (or whose owner let the lease run out) is claimed, loaded and rebuilt as a room under its own id.
 * While running, the machine renews its leases; on SIGTERM it saves and hands over every match, then exits.
 */
import { reportError, reportOps } from './observability/sentry.ts';
import { metrics } from './metrics.ts';
import { matchMaker, type Server } from '@colyseus/core';
import { ENGINE_VERSION } from '@rollisle/engine';
import type { Db } from './db/client.ts';
import {
  claimMatch,
  finishMatch,
  listRecoverable,
  loadForRecovery,
  orphanMatchesOfUser,
  ownerOfVersion,
  releaseFinished,
  releaseLeases,
  renewLeases,
} from './db/matches-repo.ts';
import { MatchRoom, pendingRestores, SHUTDOWN_FLUSH_MS } from './match-room.ts';
import { MATCH_ROOM } from './server.ts';
import { LEASE_MS } from './db/pg-store.ts';
import { FINISHED_ROUTE_MS, type ClaimOutcome } from './deploy/routing.ts';

/** D81: a lease lasts 10 s (LEASE_MS, the store's) and is renewed every 3 s. */
export { LEASE_MS };
export const LEASE_RENEW_MS = 3_000;
/**
 * Network audit r3 M4: a match of another rules version that another machine held is left to it this long after its
 * lease ran out (a slot that crashed during a rollout comes back and plays it on); then it is abandoned as before.
 */
export const FOREIGN_VERSION_GRACE_MS = 5 * 60_000;
/** Foreign-version matches left during the grace: asked once more when it ends, so one nobody comes back to ends. */
const graceChecks = new Set<string>();

export interface RestoreReport {
  readonly restored: string[];
  readonly abandoned: string[];
  readonly failed: string[];
  readonly ms: number;
}

/** Rebuilds the recoverable matches as rooms. Call after `createGameServer()` and before `listen()`. */
export async function restoreMatches(
  db: Db,
  machineId: string,
  now: () => number = Date.now,
): Promise<RestoreReport> {
  const t0 = performance.now();
  const report: RestoreReport = { restored: [], abandoned: [], failed: [], ms: 0 };
  // The matchmaker gets its process id asynchronously after the server is constructed.
  await matchMaker.onReady;
  for (const { id } of await listRecoverable(db, machineId, new Date(now()))) {
    const r = await restoreMatch(db, id, machineId, now);
    if (r === 'restored') report.restored.push(id);
    else if (r === 'abandoned') report.abandoned.push(id);
    else if (r === 'failed') report.failed.push(id);
  }
  return { ...report, ms: Math.round(performance.now() - t0) };
}

export type RestoreOutcome = 'restored' | 'abandoned' | 'failed' | 'taken';

/**
 * Claims one live match and rebuilds it as a room (#64 claim path): at boot for every recoverable match, and by the
 * deploy routing (#72) when a request names a match whose owner let the lease run out. `taken` = another machine
 * holds a valid lease, the match is gone, or it has another rules version and its last owner may still come back
 * (FOREIGN_VERSION_GRACE_MS).
 */
export async function restoreMatch(
  db: Db,
  id: string,
  machineId: string,
  now: () => number = Date.now,
): Promise<RestoreOutcome> {
  try {
    const before = await ownerOfVersion(db, id);
    if (
      before !== null &&
      before.engineVersion !== ENGINE_VERSION &&
      before.ownerMachine !== machineId &&
      now() - before.leaseUntil.getTime() < FOREIGN_VERSION_GRACE_MS
    ) {
      if (!graceChecks.has(id)) {
        graceChecks.add(id);
        const wait = before.leaseUntil.getTime() + FOREIGN_VERSION_GRACE_MS - now();
        setTimeout(() => {
          graceChecks.delete(id);
          void restoreMatch(db, id, machineId, now);
        }, wait).unref();
      }
      return 'taken';
    }
    const claimed = await claimMatch(
      db,
      id,
      machineId,
      new Date(now()),
      new Date(now() + LEASE_MS),
    );
    if (claimed === null) return 'taken';
    const rec = await loadForRecovery(db, id);
    if (rec === null) return 'taken';
    if (rec.match.engineVersion !== ENGINE_VERSION) {
      // D164: no snapshot migration between engine versions in MVP; #72 keeps this from happening in deploys.
      console.error(
        `match ${id}: engine ${rec.match.engineVersion}, server runs ${ENGINE_VERSION}: abandoned`,
      );
      await finishMatch(db, id, machineId, 'abandoned', new Date(now()));
      metrics.matchesFinished.inc('abandoned');
      reportOps('match.abandoned');
      return 'abandoned';
    }
    pendingRestores.set(id, rec);
    await matchMaker.createRoom(MATCH_ROOM, { restore: id });
    return 'restored';
  } catch (e) {
    pendingRestores.delete(id);
    console.error(`match ${id}: restore failed`, e);
    // Without a room the lease would be renewed forever and nobody could take the match: end it instead.
    await finishMatch(db, id, machineId, 'abandoned', new Date(now())).catch((err: unknown) =>
      console.error(`match ${id}: abandon after failed restore failed`, (err as Error).message),
    );
    metrics.matchesFinished.inc('abandoned');
    reportError('restore', e);
    reportOps('match.abandoned');
    return 'failed';
  }
}

/**
 * Scenario audit r7 group 3 (spec §25 З407): `GET /api/me/match` found nothing in play here or on a live peer, so the
 * matches of `userId` that nobody holds are claimed now through `claim` (the routing's, which builds one room per
 * match however many ask). The restored room counts the pause on from its snapshot and ends one that ran out. True when
 * one was restored here or another machine took it first: the caller looks again. A draining machine claims nothing.
 */
export async function claimOrphansOf(
  db: Db,
  userId: string,
  machineId: string,
  claim: (matchId: string) => Promise<ClaimOutcome>,
  now: () => number = Date.now,
): Promise<boolean> {
  if (MatchRoom.draining || MatchRoom.deployDraining) return false;
  let ids: string[];
  try {
    ids = await orphanMatchesOfUser(db, userId, machineId, new Date(now()));
  } catch (e) {
    console.error('looking up matches nobody holds failed', (e as Error).message);
    return false;
  }
  let found = false;
  for (const id of ids) {
    if (MatchRoom.draining || MatchRoom.deployDraining) break;
    const r = await claim(id);
    if (r === 'restored') MatchRoom.settleRestored(id);
    if (r !== 'gone') found = true;
  }
  return found;
}

/** Renews this machine's leases every LEASE_RENEW_MS; returns a stop function. */
export function startLeaseRenewal(
  db: Db,
  machineId: string,
  now: () => number = Date.now,
): () => void {
  const timer = setInterval(() => {
    renewLeases(db, machineId, new Date(now() + LEASE_MS)).catch((e: unknown) =>
      console.error('lease renewal failed', (e as Error).message),
    );
  }, LEASE_RENEW_MS);
  timer.unref();
  return () => clearInterval(timer);
}

let shuttingDown: Promise<void> | null = null;

/**
 * SIGTERM (D81, #64): no new rooms; every match is saved and closed with 4104; leases are released so the next
 * process can claim at once; then `exit(0)`. Repeated signals get the same shutdown.
 */
export function shutdown(
  server: Server,
  opts: {
    readonly db: Db | null;
    readonly machineId: string;
    readonly stopLeases?: () => void;
    readonly exit?: (code: number) => void;
  },
): Promise<void> {
  if (shuttingDown !== null) return shuttingDown;
  shuttingDown = (async () => {
    MatchRoom.draining = true;
    const t0 = performance.now();
    // Leases are renewed while the rooms flush (up to SHUTDOWN_FLUSH_MS), so nobody claims a match still being written.
    await Promise.all([...MatchRoom.live].map((r) => r.prepareShutdown()));
    // Network audit r1 H2: journals of closed rooms that storage has not taken yet get the same flush window.
    if (MatchRoom.unwritten.size > 0) {
      let timer: NodeJS.Timeout | undefined;
      await Promise.race([
        Promise.all(MatchRoom.unwritten),
        new Promise((r) => {
          timer = setTimeout(r, SHUTDOWN_FLUSH_MS);
        }),
      ]);
      clearTimeout(timer);
    }
    opts.stopLeases?.();
    if (opts.db !== null) {
      await releaseLeases(opts.db, opts.machineId, new Date()).catch((e: unknown) =>
        console.error('releasing leases failed', (e as Error).message),
      );
      // Network audit r5 M1 review: results rooms close with this machine, so the new one answers for them at once.
      await releaseFinished(
        opts.db,
        opts.machineId,
        new Date(Date.now() - FINISHED_ROUTE_MS),
      ).catch((e: unknown) =>
        console.error('releasing finished matches failed', (e as Error).message),
      );
    }
    console.log(`shutdown: matches handed over in ${Math.round(performance.now() - t0)} ms`);
    await server.gracefullyShutdown(false).catch(() => undefined);
    (opts.exit ?? process.exit)(0);
  })();
  return shuttingDown;
}

/** Tests only: lets a second shutdown run in the same process. */
export function resetShutdownForTests(): void {
  shuttingDown = null;
  MatchRoom.draining = false;
}
