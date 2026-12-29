/**
 * Release checklist row 10 (#128): what a restored backup says about the daily retention run (#122). Reads
 * `retention_state` only: names of rules, times and failure counts, nothing about a person, so it may go to the public
 * log of the restore test.
 */
import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { RULES } from '../retention/rules.ts';
import { RETENTION_CHECK_MS, RETENTION_EVERY_MS } from '../retention/runner.ts';

/** The runner starts within an hour of being due; half an hour more covers the run itself and the dump. */
export const RETENTION_FRESH_MS = RETENTION_EVERY_MS + RETENTION_CHECK_MS + 30 * 60_000;

export interface RetentionRow {
  readonly name: string;
  readonly failures: number;
  readonly lastRunAt: Date | null;
}

export interface RetentionEvidence {
  readonly line: string;
  /** What keeps the row of the checklist open; empty = the runner ran in time and no rule failed. */
  readonly warnings: readonly string[];
}

export async function readRetentionState(db: Db): Promise<RetentionRow[]> {
  const r = await db.execute<{ name: string; failures: number; ms: string | null }>(sql`
    select name, failures, floor(extract(epoch from last_run_at) * 1000)::bigint::text as ms
    from retention_state order by name`);
  return r.rows.map((x) => ({
    name: x.name,
    failures: x.failures,
    lastRunAt: x.ms === null ? null : new Date(Number(x.ms)),
  }));
}

/** `takenAt`: when the dump was made; null = unknown, then the age of the last run is not judged. */
export function retentionEvidence(
  rows: readonly RetentionRow[],
  takenAt: Date | null,
  ruleNames: readonly string[] = RULES.map((r) => r.name),
): RetentionEvidence {
  const last = rows.find((r) => r.name === 'runner')?.lastRunAt ?? null;
  if (last === null) {
    const never = 'the retention runner has never finished a run';
    return { line: `retention: ${never}`, warnings: [never] };
  }
  // Only today's rules: the row of a removed one stays in the table.
  const rules = rows.filter((r) => ruleNames.includes(r.name));
  // A run that spends its time budget skips the rules left and does not touch their rows; one day of that is normal.
  const starved = ruleNames.filter((name) => {
    const at = rules.find((r) => r.name === name)?.lastRunAt ?? null;
    return at === null || last.getTime() - at.getTime() > 2 * RETENTION_FRESH_MS;
  });
  const failing = rules.filter((r) => r.failures > 0);
  const failed = failing.map((r) => `${r.name} (${r.failures} in a row)`).join(', ');
  const ageMs = takenAt === null ? null : takenAt.getTime() - last.getTime();
  const age = ageMs === null ? '' : `, ${(ageMs / 3_600_000).toFixed(1)} h before the dump`;
  const warnings: string[] = [];
  if (ageMs !== null && ageMs > RETENTION_FRESH_MS)
    warnings.push(
      `the last retention run ended ${(ageMs / 3_600_000).toFixed(1)} h before the dump`,
    );
  if (failing.length > 0) warnings.push(`retention rules failed: ${failed}`);
  if (starved.length > 0)
    warnings.push(`retention rules without a run in two days: ${starved.join(', ')}`);
  return {
    line: `retention: last run ${last.toISOString()}${age}; ${rules.length} of ${ruleNames.length} rules ran, failed: ${failed || 'none'}`,
    warnings,
  };
}
