/**
 * Postgres connection (spec #62): drizzle-orm over a node-postgres Pool. The server is a long-lived process, so the
 * pooled TCP driver fits better than Neon's serverless driver. Neon's pooler (PgBouncer, transaction mode) keeps no
 * session state: no SET, no session advisory locks, no LISTEN. DATABASE_URL comes only from the environment.
 */
import type { SQL } from 'drizzle-orm';
import { drizzle, type NodePgDatabase, NodePgSession } from 'drizzle-orm/node-postgres';
import { PgDialect, type PreparedQueryConfig } from 'drizzle-orm/pg-core';
import pg from 'pg';
import * as schema from './schema.ts';

export type Db = NodePgDatabase<typeof schema>;

export interface DbHandle {
  readonly db: Db;
  close(): Promise<void>;
}

export function databaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env['DATABASE_URL'];
  if (url === undefined || url === '') throw new Error('DATABASE_URL is not set');
  return url;
}

export function connect(url: string, max = 10): DbHandle {
  // A hung query must fail, so the writer retries and a long outage pauses the match (#63) instead of hanging.
  const pool = new pg.Pool({
    connectionString: url,
    max,
    connectionTimeoutMillis: 5000,
    query_timeout: 10_000,
  });
  // An idle client that loses its connection must not crash the process.
  pool.on('error', (e) => console.error('postgres pool error', e.message));
  const db = drizzle({ client: pool, schema });
  return { db, close: () => pool.end() };
}

const dialect = new PgDialect();

/**
 * `db.execute` for a statement that runs all the time: under a name Postgres parses and plans it once per connection.
 * One name = one text, always the same; everything that varies is a parameter. A transaction runs it unnamed.
 */
export async function executeNamed(
  db: Db,
  name: string,
  query: SQL,
): Promise<{ readonly rows: readonly unknown[] }> {
  const pool = '$client' in db ? db.$client : null;
  if (!(pool instanceof pg.Pool)) return db.execute(query);
  return new NodePgSession(pool, dialect, undefined)
    .prepareQuery<PreparedQueryConfig & { execute: pg.QueryResult }>(
      dialect.sqlToQuery(query),
      undefined,
      name,
      false,
    )
    .execute();
}
