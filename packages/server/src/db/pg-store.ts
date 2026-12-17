/** `MatchStore` on Postgres through the matches repository (#62, #63). */
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { sql } from 'drizzle-orm';
import type { MatchStore } from '../persistence.ts';
import type { Db } from './client.ts';
import {
  abandonStaleWaiting,
  appendActions,
  createMatch,
  finishMatch,
  startMatch,
} from './matches-repo.ts';

/** Lease of a match row before #64 renews it (D81: 10 s). */
export const LEASE_MS = 10_000;

export class PgMatchStore implements MatchStore {
  readonly machineId: string;
  private readonly db: Db;
  private readonly serverBuild: string;
  private readonly now: () => number;

  constructor(db: Db, machineId: string, serverBuild: string, now: () => number = Date.now) {
    this.db = db;
    this.machineId = machineId;
    this.serverBuild = serverBuild;
    this.now = now;
  }

  async createWaiting(m: {
    id: string;
    code: string | null;
    seats: number;
    settings: unknown;
  }): Promise<void> {
    const now = this.now();
    if (m.code !== null) await abandonStaleWaiting(this.db, this.machineId, m.code, new Date(now));
    await createMatch(this.db, {
      ...m,
      ownerMachine: this.machineId,
      leaseUntil: new Date(now + LEASE_MS),
      engineVersion: ENGINE_VERSION,
      serverBuild: this.serverBuild,
      protocolVersion: PROTOCOL_VERSION,
    });
  }

  start: MatchStore['start'] = (matchId, seats, now) => startMatch(this.db, matchId, seats, now);

  append: MatchStore['append'] = (matchId, expectedSeq, entries, snapshot) =>
    appendActions(this.db, matchId, this.machineId, expectedSeq, entries, snapshot);

  async finish(matchId: string, now: Date): Promise<void> {
    await finishMatch(this.db, matchId, this.machineId, 'finished', now);
  }

  async ping(): Promise<void> {
    await this.db.execute(sql`select 1`);
  }
}
