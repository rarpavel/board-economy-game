/**
 * Issue 130: the 8-week rule (D187) on the dashboard (deploy/stats/provisioning/dashboards/product.json). The panel's own
 * query runs here: once on the real views, then on made-up weeks in temporary tables that stand in for them.
 */
import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';

interface Panel {
  readonly title: string;
  readonly targets: readonly { readonly rawSql: string }[];
}
const { panels } = JSON.parse(
  readFileSync(
    new URL('../../../../deploy/stats/provisioning/dashboards/product.json', import.meta.url),
    'utf8',
  ),
) as { panels: readonly Panel[] };
const query = panels.find((p) => p.title.startsWith('Правило 8 тижнів'))?.targets[0]?.rawSql ?? '';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl(), 1);
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

interface Week {
  readonly cohort: number;
  readonly back: number;
  readonly solo: number;
  readonly people: number;
}
type Rows = readonly Record<string, unknown>[];

/** The panel over `weeks`, the newest first; the current week and the ninth are filled to be left out. */
async function panel(weeks: readonly Week[]): Promise<Rows> {
  let rows: Rows = [];
  await h.db.transaction(async (tx) => {
    // pg_temp comes before public, so the query reads these instead of the views of the same names.
    await tx.execute(
      sql`create temp table v_returns_daily (day date, cohort_d7 int, d7 int) on commit drop`,
    );
    await tx.execute(
      sql`create temp table v_matches_daily (day date, kind text, finished int) on commit drop`,
    );
    const outside: Week = { cohort: 1000, back: 1000, solo: 0, people: 1000 };
    const all = [outside, ...weeks, ...(weeks.length === 8 ? [outside] : [])];
    for (const [ago, w] of all.entries()) {
      const day = sql`(date_trunc('week', now() at time zone 'UTC')::date - ${7 * ago}::int)`;
      await tx.execute(sql`insert into v_returns_daily values (${day}, ${w.cohort}, ${w.back})`);
      await tx.execute(
        sql`insert into v_matches_daily values (${day}, 'solo', ${w.solo}), (${day}, 'with_friends', ${w.people})`,
      );
    }
    rows = (await tx.execute(sql.raw(query))).rows as Rows;
  });
  return rows;
}
const eight = (w: Week): Week[] => Array.from({ length: 8 }, () => w);

describe('the 8-week rule on the dashboard (issue 130, D187)', () => {
  it('runs on the real views: a total and 8 weeks', async () => {
    const { rows } = await h.db.execute(sql.raw(query));
    expect(rows).toHaveLength(9);
    expect(rows[0]).toMatchObject({ week: 'усі 8 тижнів' });
  });

  it('stops new features only when both shares are under their limits', async () => {
    const both = await panel(eight({ cohort: 100, back: 3, solo: 86, people: 14 }));
    expect(both).toHaveLength(9);
    expect(both[0]).toMatchObject({
      cohort_d7: 800,
      d7_pct: '3.0',
      finished: 800,
      people_2_plus_pct: '14.0',
      verdict: 'СТОП нових фіч',
    });
    expect(both.slice(1).every((r) => r['verdict'] === '')).toBe(true);
    const at = [
      { cohort: 100, back: 4, solo: 86, people: 14 },
      { cohort: 100, back: 3, solo: 85, people: 15 },
    ];
    for (const w of at) expect((await panel(eight(w)))[0]?.['verdict']).toBe('продовжуємо');
  });

  it('gives no verdict before 8 weeks since the first match or without a cohort', async () => {
    const low: Week = { cohort: 100, back: 0, solo: 100, people: 0 };
    expect((await panel(eight(low).slice(1)))[0]?.['verdict']).toBe('ще замало даних');
    expect((await panel(eight({ ...low, cohort: 0 })))[0]?.['verdict']).toBe('ще замало даних');
    expect((await panel(eight(low)))[0]?.['verdict']).toBe('СТОП нових фіч');
  });

  it('a week without matches in the middle does not hide a stop', async () => {
    const weeks = eight({ cohort: 100, back: 0, solo: 100, people: 0 });
    weeks[3] = { cohort: 0, back: 0, solo: 0, people: 0 };
    expect((await panel(weeks))[0]?.['verdict']).toBe('СТОП нових фіч');
  });
});
