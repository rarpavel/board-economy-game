/** `MatchStore` on Postgres through the matches repository (#62, #63). */
import { BOTS_CONFIG_VERSION } from '@rollisle/bots';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { sql } from 'drizzle-orm';
import type { MatchStore } from '../persistence.ts';
import type { Db } from './client.ts';
import {
  abandonStaleWaiting,
  abandonWaiting,
  appendActions,
  createMatch,
  finishMatch,
  setLiveStatus,
  startMatch,
  takeBotSeat,
  writeSnapshot,
  writtenUpTo,
} from './matches-repo.ts';

/** Lease of a match row before #64 renews it (D81: 10 s). */
export const LEASE_MS = 10_000;

const UNIQUE_VIOLATION = '23505';

/** SQLSTATE of a node-postgres error, also when drizzle wraps it in `cause`. */
function pgCode(e: unknown): string | undefined {
  const err = e as { code?: unknown; cause?: { code?: unknown } } | null;
  const code = err?.code ?? err?.cause?.code;
  return typeof code === 'string' ? code : undefined;
}

export class PgMatchStore implements MatchStore {
  readonly machineId: string;
  private readonly db: Db;
  private readonly serverBuild: string;
  private readonly now: () => number;
  /** Rooms of this process whose row is still `waiting` in the DB (their code may already be free in memory). */
  private readonly waiting = new Set<string>();
  /** Matches whose last journal write failed without an answer: it may have landed all the same. */
  private readonly unsure = new Set<string>();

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
    aliasScope?: string | null;
  }): Promise<void> {
    const now = this.now();
    if (m.code !== null) {
      await abandonStaleWaiting(this.db, this.machineId, m.code, [...this.waiting], new Date(now));
    }
    this.waiting.add(m.id);
    await createMatch(this.db, {
      ...m,
      ownerMachine: this.machineId,
      leaseUntil: new Date(now + LEASE_MS),
      engineVersion: ENGINE_VERSION,
      botsVersion: BOTS_CONFIG_VERSION,
      serverBuild: this.serverBuild,
      protocolVersion: PROTOCOL_VERSION,
    }).catch((e: unknown) => {
      this.waiting.delete(m.id);
      throw e;
    });
  }

  async start(...[matchId, seats, now, settings]: Parameters<MatchStore['start']>): Promise<void> {
    await startMatch(this.db, matchId, seats, now, settings);
    this.waiting.delete(matchId);
  }

  async abandon(matchId: string, now: Date): Promise<void> {
    await abandonWaiting(this.db, matchId, this.machineId, now);
    this.waiting.delete(matchId);
  }

  async append(...args: Parameters<MatchStore['append']>): ReturnType<MatchStore['append']> {
    const [matchId, expectedSeq, entries, snapshot] = args;
    const write = (from: number): ReturnType<MatchStore['append']> =>
      appendActions(
        this.db,
        matchId,
        this.machineId,
        from,
        entries.slice(from - expectedSeq),
        snapshot,
      );
    try {
      let r = await write(expectedSeq);
      if (!r.ok && this.unsure.has(matchId)) {
        // The write before this one failed without an answer: its entries come again here, maybe with newer ones
        // after them. If they were stored after all, that is no conflict: only the rest is left to write.
        const upTo = await writtenUpTo(this.db, matchId, this.machineId, expectedSeq, entries);
        if (upTo === expectedSeq + entries.length) r = { ok: true };
        else if (upTo !== null && upTo > expectedSeq) r = await write(upTo);
      }
      this.unsure.delete(matchId);
      return r;
    } catch (e) {
      // The journal primary key is the second guard of the optimistic lock (#63 decision 3).
      if (pgCode(e) === UNIQUE_VIOLATION) {
        this.unsure.delete(matchId);
        return { ok: false, reason: 'conflict' };
      }
      this.unsure.add(matchId);
      throw e;
    }
  }

  snapshot(...[matchId, snap]: Parameters<NonNullable<MatchStore['snapshot']>>): Promise<boolean> {
    return writeSnapshot(this.db, matchId, this.machineId, snap);
  }

  setStatus(
    ...[matchId, status]: Parameters<NonNullable<MatchStore['setStatus']>>
  ): Promise<boolean> {
    return setLiveStatus(this.db, matchId, this.machineId, status);
  }

  async callFriend(
    ...[matchId, seat]: Parameters<NonNullable<MatchStore['callFriend']>>
  ): Promise<void> {
    const ok = await takeBotSeat(this.db, matchId, this.machineId, seat);
    // Not the owner any more: the next journal write meets the conflict and the room closes (D81).
    if (!ok) console.error(`match ${matchId}: friend seat ${seat.seat} not stored (not the owner)`);
  }

  async finish(...[matchId, now, turns]: Parameters<MatchStore['finish']>): Promise<void> {
    // Scenario audit r2 group 5 M3: a match no person made a turn in (everyone left at the role pick) is not a played
    // match: it ends as abandoned, so nobody stops being a newcomer (D118) and no first-match reward runs. Turns a
    // substitute played for an absent person (#67) do not count as that person playing.
    const played =
      turns === undefined || turns.length === 0 || turns.some((t) => t.total - t.substituted > 0);
    await finishMatch(
      this.db,
      matchId,
      this.machineId,
      played ? 'finished' : 'abandoned',
      now,
      turns,
    );
  }

  async ping(): Promise<void> {
    await this.db.execute(sql`select 1`);
  }
}
