/** #75: the restore check on a real Postgres (DATABASE_URL; CI job `db`). */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { seedSampleMatches } from './sample-matches.ts';
import { verifyRestore } from './verify-restore.ts';

let h: DbHandle;
let ids: string[] = [];

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  ids = await seedSampleMatches(h.db, 2, 7500);
});
afterAll(async () => {
  await h.close();
});

describe('verifyRestore (#75)', () => {
  it('finds the tables, counts rows and replays finished matches without problems', async () => {
    // Other DB test files share this database: only the problems of this file's matches count.
    const r = await verifyRestore(h.db, 1000);
    expect(r.problems.filter((p) => ids.some((id) => p.includes(id)))).toEqual([]);
    expect(r.finished).toBeGreaterThanOrEqual(2);
    expect(r.journalRows).toBeGreaterThan(0);
    expect(r.replayed).toBeGreaterThanOrEqual(2);
  });

  it('reports a snapshot that replay does not reproduce', async () => {
    const id = ids[0] ?? '';
    const before = await h.db.execute<{ state: unknown }>(
      sql`select state from snapshots where match_id = ${id}`,
    );
    await h.db.execute(
      sql`update snapshots set state = jsonb_set(state, '{seq}', to_jsonb((state->>'seq')::int + 1))
          where match_id = ${id}`,
    );
    try {
      const r = await verifyRestore(h.db, 1000);
      expect(r.problems).toContain(
        `match ${id}: replay(journal) differs from the snapshot at seq ${String(
          (before.rows[0]?.state as { seq: number }).seq,
        )}`,
      );
    } finally {
      await h.db.execute(
        sql`update snapshots set state = ${JSON.stringify(before.rows[0]?.state)}::jsonb where match_id = ${id}`,
      );
    }
  });

  it('reports a gap in the journal', async () => {
    const id = ids[1] ?? '';
    const row = await h.db.execute<{
      seq: number;
      actor: number | null;
      client_action_id: string | null;
      action: unknown;
    }>(
      sql`select seq, actor, client_action_id, action from journal where match_id = ${id} and seq = 2`,
    );
    await h.db.execute(sql`delete from journal where match_id = ${id} and seq = 2`);
    try {
      const r = await verifyRestore(h.db, 1000);
      expect(r.problems.some((p) => p.startsWith(`match ${id}: journal has gaps`))).toBe(true);
    } finally {
      const j = row.rows[0];
      if (j !== undefined) {
        await h.db.execute(
          sql`insert into journal (match_id, seq, actor, client_action_id, action)
              values (${id}, ${j.seq}, ${j.actor}, ${j.client_action_id}, ${JSON.stringify(j.action)}::jsonb)`,
        );
      }
    }
  });
});
