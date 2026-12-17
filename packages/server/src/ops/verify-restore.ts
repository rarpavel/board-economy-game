/**
 * Checks a database restored from a backup (spec #75 decision 4, D92): the game and Better Auth tables exist, a
 * database with finished matches also has journal rows, and for up to `sample` finished matches replaying the
 * journal through the engine gives exactly the stored snapshot. Read-only: it never writes.
 */
import { isDeepStrictEqual } from 'node:util';
import { ENGINE_VERSION, type MatchState } from '@rollisle/engine';
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { toJournalEntry } from '../db/journal-entry.ts';
import { replay } from '../match.ts';

/** Game tables of #62 and Better Auth tables of #69. */
export const REQUIRED_TABLES = [
  'matches',
  'match_seats',
  'journal',
  'snapshots',
  'users',
  'sessions',
  'accounts',
  'verifications',
] as const;

export interface RestoreReport {
  readonly matches: number;
  readonly finished: number;
  readonly journalRows: number;
  readonly users: number;
  /** Finished matches whose replay was compared with the snapshot. */
  readonly replayed: number;
  readonly problems: readonly string[];
}

const count = async (db: Db, table: string, where = 'true'): Promise<number> => {
  const r = await db.execute<{ n: number }>(
    sql.raw(`select count(*)::int as n from ${table} where ${where}`),
  );
  return r.rows[0]?.n ?? 0;
};

/** JSONB drops `undefined` fields and reorders keys; compare the JSON value only. */
const asJson = (v: unknown): unknown => JSON.parse(JSON.stringify(v)) as unknown;

export async function verifyRestore(db: Db, sample = 5): Promise<RestoreReport> {
  const problems: string[] = [];
  const missing: string[] = [];
  for (const t of REQUIRED_TABLES) {
    const r = await db.execute<{ t: string | null }>(
      sql`select to_regclass(${`public.${t}`})::text as t`,
    );
    if ((r.rows[0]?.t ?? null) === null) missing.push(t);
  }
  if (missing.length > 0) {
    return {
      matches: 0,
      finished: 0,
      journalRows: 0,
      users: 0,
      replayed: 0,
      problems: [`missing tables: ${missing.join(', ')}`],
    };
  }

  const matches = await count(db, 'matches');
  const finished = await count(db, 'matches', `status = 'finished'`);
  const journalRows = await count(db, 'journal');
  const users = await count(db, 'users');
  if (finished > 0 && journalRows === 0)
    problems.push('finished matches exist but journal is empty');

  // Finished matches of this engine version (D164: an older engine's journal need not replay on the current one)
  // whose full journal is still kept (#122 reduces old ones to a summary) and has a snapshot.
  // Postgres random() picks the sample; the server's own randomness rules (crypto only) concern game state.
  const picked = await db.execute<{ id: string; seq: number; state: unknown }>(sql`
    select m.id, s.seq, s.state
    from matches m join snapshots s on s.match_id = m.id
    where m.status = 'finished'
      and m.engine_version = ${ENGINE_VERSION}
      and exists (select 1 from journal j where j.match_id = m.id and j.seq = 1)
    order by random()
    limit ${sample}`);
  for (const row of picked.rows) {
    const rows = await db.execute<{
      seq: number;
      actor: number | null;
      client_action_id: string | null;
      action: unknown;
    }>(sql`select seq, actor, client_action_id, action from journal
           where match_id = ${row.id} and seq <= ${row.seq} order by seq`);
    if (rows.rows.length !== row.seq || rows.rows.some((r, i) => r.seq !== i + 1)) {
      problems.push(`match ${row.id}: journal has gaps before seq ${row.seq}`);
      continue;
    }
    let state: MatchState;
    try {
      state = replay(
        rows.rows.map((r) =>
          toJournalEntry({
            seq: r.seq,
            actor: r.actor,
            clientActionId: r.client_action_id,
            action: r.action,
          }),
        ),
      );
    } catch (e) {
      problems.push(`match ${row.id}: ${(e as Error).message}`);
      continue;
    }
    if (!isDeepStrictEqual(asJson(state), asJson(row.state))) {
      problems.push(`match ${row.id}: replay(journal) differs from the snapshot at seq ${row.seq}`);
    }
  }
  return { matches, finished, journalRows, users, replayed: picked.rows.length, problems };
}
