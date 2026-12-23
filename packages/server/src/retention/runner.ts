/**
 * The retention runner (#122 decision 1): once a day one server process takes the lease row of `retention_state`,
 * runs every rule in batches of 1 000 within a time budget, logs and counts what went, and records failures per
 * rule. A rule that fails on two runs in a row sends the `retention.failed` ops event (#74 alert). What the budget
 * leaves is picked up by the next run. `retentionDryRun` counts the same rows and deletes nothing (decision 5).
 */
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { retentionState } from '../db/schema.ts';
import { metrics } from '../metrics.ts';
import { reportError, reportOps } from '../observability/sentry.ts';
import { RULES, type RetentionRule, type RetentionRuleName } from './rules.ts';
import { checkOpenReports } from '../friends/report-watch.ts';

export const RETENTION_BATCH = 1000;
/** Time budget of one run. */
export const RETENTION_BUDGET_MS = 5 * 60_000;
/** How often a process checks whether the daily run is due. */
export const RETENTION_CHECK_MS = 60 * 60_000;
/** A run is due this long after the last one ended (a day, minus slack for the hourly check). */
export const RETENTION_EVERY_MS = 23 * 60 * 60_000;
/** A run that dies keeps the lease this much past its budget; then another process may take over. */
const LEASE_SLACK_MS = 10 * 60_000;
const RUNNER = 'runner';

export interface RuleOutcome {
  readonly name: RetentionRuleName;
  readonly deleted: number;
  /** False when the budget ran out before the rule had nothing left, or the rule failed. */
  readonly done: boolean;
  /** Present when the rule failed: the error message. */
  readonly error?: string;
  /** Rows past the term kept on purpose (finished matches without their summary yet). */
  readonly blocked?: number;
}

export interface RetentionOptions {
  readonly clock?: () => Date;
  readonly batch?: number;
  readonly budgetMs?: number;
  readonly rules?: readonly RetentionRule[];
}

/** Takes the daily lease (returns its end, the owner's token), or null when another process holds it or the last run is under a day old. */
async function takeLease(db: Db, now: Date, budgetMs: number): Promise<Date | null> {
  await db.insert(retentionState).values({ name: RUNNER }).onConflictDoNothing();
  // Milliseconds as in the database (timestamptz keeps microseconds), so the release can match it exactly.
  const until = new Date(now.getTime() + budgetMs + LEASE_SLACK_MS);
  const taken = await db
    .update(retentionState)
    .set({ leaseUntil: until })
    .where(
      and(
        eq(retentionState.name, RUNNER),
        or(isNull(retentionState.leaseUntil), lt(retentionState.leaseUntil, now)),
        or(
          isNull(retentionState.lastRunAt),
          lt(retentionState.lastRunAt, new Date(now.getTime() - RETENTION_EVERY_MS + 1)),
        ),
      ),
    )
    .returning({ name: retentionState.name });
  return taken.length === 1 ? until : null;
}

/** Records a rule's run; returns its failures in a row. */
async function recordRule(
  db: Db,
  name: RetentionRuleName,
  failed: boolean,
  at: Date,
): Promise<number> {
  const [row] = await db
    .insert(retentionState)
    .values({ name, failures: failed ? 1 : 0, lastRunAt: at })
    .onConflictDoUpdate({
      target: retentionState.name,
      set: {
        failures: failed ? sql`${retentionState.failures} + 1` : 0,
        lastRunAt: at,
      },
    })
    .returning({ failures: retentionState.failures });
  return row?.failures ?? 0;
}

async function runRule(
  db: Db,
  rule: RetentionRule,
  clock: () => Date,
  batch: number,
  deadline: number,
): Promise<RuleOutcome> {
  let total = 0;
  try {
    const blocked = rule.blocked === undefined ? undefined : await rule.blocked(db, clock());
    for (;;) {
      if (clock().getTime() >= deadline) return outcome(rule.name, total, false, blocked);
      const n = await rule.deleteBatch(db, clock(), batch);
      total += n;
      metrics.retentionDeleted.inc(rule.name, n);
      if (n < batch) return outcome(rule.name, total, true, blocked);
    }
  } catch (e) {
    return { name: rule.name, deleted: total, done: false, error: (e as Error).message };
  }
}

function outcome(
  name: RetentionRuleName,
  deleted: number,
  done: boolean,
  blocked: number | undefined,
): RuleOutcome {
  return blocked === undefined ? { name, deleted, done } : { name, deleted, done, blocked };
}

/**
 * Runs every rule once if this process gets the lease and the daily run is due; returns null otherwise. Rules the
 * budget never reached are reported as not done and not counted as failures.
 */
export async function runRetention(
  db: Db,
  options: RetentionOptions = {},
): Promise<RuleOutcome[] | null> {
  const clock = options.clock ?? (() => new Date());
  const batch = options.batch ?? RETENTION_BATCH;
  const budgetMs = options.budgetMs ?? RETENTION_BUDGET_MS;
  const rules = options.rules ?? RULES;
  const start = clock().getTime();
  const lease = await takeLease(db, new Date(start), budgetMs);
  if (lease === null) return null;
  const deadline = start + budgetMs;
  const outcomes: RuleOutcome[] = [];
  try {
    for (const rule of rules) {
      if (clock().getTime() >= deadline) {
        outcomes.push({ name: rule.name, deleted: 0, done: false });
        continue;
      }
      const o = await runRule(db, rule, clock, batch, deadline);
      outcomes.push(o);
      const failures = await recordRule(db, rule.name, o.error !== undefined, clock());
      if (o.error !== undefined) {
        console.error(`retention rule ${o.name} failed (${failures} in a row): ${o.error}`);
        if (failures >= 2) reportOps('retention.failed');
      }
      if ((o.blocked ?? 0) > 0) {
        console.warn(
          `retention: ${o.blocked} finished matches past 30 days wait for their summary`,
        );
        // Decision 3: the meta job writes the summary; one that failed or never ran needs an operator.
        reportOps('retention.blocked');
      }
    }
  } finally {
    await db
      .update(retentionState)
      .set({ lastRunAt: clock(), leaseUntil: null })
      // Only our own lease: a run that outlived it must not end another process's run.
      .where(and(eq(retentionState.name, RUNNER), eq(retentionState.leaseUntil, lease)));
  }
  const summary = outcomes
    .map(
      (o) =>
        `${o.name} ${o.deleted}${o.done ? '' : o.error === undefined ? ' (budget)' : ' (failed)'}`,
    )
    .join(', ');
  console.log(`retention: ${summary}`);
  // D311: the daily look at open player reports rides on the same lease (one process, once a day).
  try {
    await checkOpenReports(db, clock());
  } catch (e) {
    reportError('reports-watch', e);
  }
  return outcomes;
}

/** What a run would delete now, per rule; deletes nothing and takes no lease. */
export async function retentionDryRun(
  db: Db,
  now: Date = new Date(),
  rules: readonly RetentionRule[] = RULES,
): Promise<{ name: RetentionRuleName; count: number; blocked?: number }[]> {
  const out: { name: RetentionRuleName; count: number; blocked?: number }[] = [];
  for (const rule of rules) {
    const count = await rule.count(db, now);
    if (rule.blocked === undefined) out.push({ name: rule.name, count });
    else out.push({ name: rule.name, count, blocked: await rule.blocked(db, now) });
  }
  return out;
}

/** Checks now and then every hour whether the daily run is due; returns the stop function. */
export function startRetention(db: Db, options: RetentionOptions = {}): () => void {
  let running = false;
  const tick = (): void => {
    if (running) return;
    running = true;
    runRetention(db, options)
      .catch((e: unknown) => reportError('retention', e))
      .finally(() => {
        running = false;
      });
  };
  tick();
  const timer = setInterval(tick, RETENTION_CHECK_MS);
  timer.unref();
  return () => clearInterval(timer);
}
