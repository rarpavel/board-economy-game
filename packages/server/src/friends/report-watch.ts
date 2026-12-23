/**
 * Safety audit r1 C1 (D311): a report must reach a person. Once a day (with the retention run, one process) open
 * reports are counted; while any is open the `reports.open` ops event goes to the shared alert channel (Sentry, tag
 * `ops`, docs/ops/README.md «Alerts»), and the count and the oldest age go to the log and to `/metrics`. Neither
 * carries a nick, an id or a reason: the moderator reads those with `moderation reports` (docs/ops/README.md «Скарги»).
 */
import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { reports } from '../db/schema.ts';
import { metrics } from '../metrics.ts';
import { reportOps } from '../observability/sentry.ts';

/** D311: a report is answered within this long (the runbook promise); the log line says when one is past it. */
export const REPORT_REACTION_MS = 72 * 60 * 60_000;

export interface ReportDigest {
  readonly open: number;
  /** Null when nothing is open. */
  readonly oldestAt: Date | null;
}

export async function openReportDigest(db: Pick<Db, 'select'>): Promise<ReportDigest> {
  const [row] = await db
    .select({
      open: sql<number>`count(*)::int`,
      oldest: sql<Date | null>`min(${reports.createdAt})`,
    })
    .from(reports)
    .where(eq(reports.status, 'open'));
  const oldest = row?.oldest ?? null;
  return { open: row?.open ?? 0, oldestAt: oldest === null ? null : new Date(oldest) };
}

/** Counts, sets the gauges, logs, and sends the ops event while anything is open. Returns the digest. */
export async function checkOpenReports(db: Pick<Db, 'select'>, now: Date): Promise<ReportDigest> {
  const d = await openReportDigest(db);
  metrics.reportsOpen.set(d.open);
  metrics.reportsOldestOpenMs.set(d.oldestAt === null ? 0 : now.getTime() - d.oldestAt.getTime());
  if (d.open > 0 && d.oldestAt !== null) {
    const late = now.getTime() - d.oldestAt.getTime() > REPORT_REACTION_MS;
    console.warn(
      `reports: ${d.open} open, oldest since ${d.oldestAt.toISOString()}${late ? ' (past 72 h)' : ''}` +
        ' — docs/ops/README.md «Скарги»',
    );
    reportOps('reports.open');
  }
  return d;
}
