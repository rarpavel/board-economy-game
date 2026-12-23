/**
 * Safety audit r1 H5 (D321): every table that points at a user (a foreign key to users, or a `user_id` column) is named
 * in EXPORT_COVERAGE, with how the support export covers it or why it is left out. A new per-user table fails here
 * until its author decides.
 */
import { getTableColumns, getTableName, isTable } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { expect, it } from 'vitest';
import * as schema from '../db/schema.ts';
import { EXPORT_COVERAGE } from './support.ts';

it('each table with a reference to users is covered by the export or named as left out', () => {
  const tables: string[] = [];
  for (const value of Object.values(schema)) {
    if (!isTable(value) || value === schema.users) continue;
    const keyed = getTableConfig(value as PgTable).foreignKeys.some(
      (fk) => fk.reference().foreignTable === schema.users,
    );
    const userColumn = Object.values(getTableColumns(value)).some((c) => c.name === 'user_id');
    if (keyed || userColumn) tables.push(getTableName(value));
  }
  expect(tables.sort()).toEqual(Object.keys(EXPORT_COVERAGE).sort());
});
