/** З882: the write of a move goes under a name, so Postgres plans it once per connection. */
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, executeNamed, type DbHandle } from './client.ts';

let h: DbHandle;
beforeAll(() => {
  h = connect(databaseUrl(), 1);
});
afterAll(async () => {
  await h.close();
});

const prepared = async (name: string): Promise<unknown> =>
  (
    await h.db.execute(
      sql`select count(*)::int as n from pg_prepared_statements where name = ${name}`,
    )
  ).rows[0]?.['n'];

it('runs under its name with new parameters each time', async () => {
  for (const n of [1, 2, 3]) {
    const r = await executeNamed(h.db, 'named_test', sql`select ${n}::int + 1 as v`);
    expect(r.rows).toEqual([{ v: n + 1 }]);
  }
  expect(await prepared('named_test')).toBe(1);
});

it('an error keeps its Postgres code, and the statement works again after it', async () => {
  const div = (n: number): ReturnType<typeof executeNamed> =>
    executeNamed(h.db, 'named_div', sql`select 10 / ${n}::int as v`);
  await expect(div(0)).rejects.toMatchObject({ cause: expect.objectContaining({ code: '22012' }) });
  expect((await div(5)).rows).toEqual([{ v: 2 }]);
});

it('inside a transaction it stays on the connection of the transaction', async () => {
  await h.db.transaction(async (tx) => {
    await tx.execute(sql`create temporary table named_tx (v int) on commit drop`);
    await executeNamed(tx, 'named_tx', sql`insert into named_tx values (${7}::int)`);
    expect((await tx.execute(sql`select v from named_tx`)).rows).toEqual([{ v: 7 }]);
  });
});
