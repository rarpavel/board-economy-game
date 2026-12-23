/**
 * Moderation of reports (#110 decision 5; safety audit r1 H2, D313): list open reports, replace or lock a nick,
 * suspend an account, close a report. Every decision writes a `moderation_log` row (who, when, whom, what, why, which
 * report), so an appeal to the support address can be answered.
 */
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { moderationLog, reports, users } from '../db/schema.ts';
import { generateNick, type NickLocale } from '../auth/nick.ts';

export interface Decision {
  /** The operator's name as typed (one person today). */
  readonly actor: string;
  readonly reason: string;
  readonly reportId?: string | null;
  readonly now: Date;
}

export interface OpenReport {
  readonly id: string;
  readonly createdAt: string;
  readonly kind: string;
  readonly targetUser: string | null;
  readonly targetNick: string;
  readonly currentNick: string | null;
  readonly matchId: string | null;
}

export async function openReports(db: Db): Promise<OpenReport[]> {
  const rows = await db
    .select({
      id: reports.id,
      createdAt: reports.createdAt,
      kind: reports.kind,
      targetUser: reports.targetUser,
      targetNick: reports.targetNick,
      currentNick: users.nick,
      matchId: reports.matchId,
    })
    .from(reports)
    .leftJoin(users, eq(users.id, reports.targetUser))
    .where(eq(reports.status, 'open'))
    .orderBy(asc(reports.createdAt));
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

async function log(
  db: Pick<Db, 'insert'>,
  target: string | null,
  action: 'reset-nick' | 'lock-nick' | 'unlock-nick' | 'suspend' | 'unsuspend' | 'close-report',
  d: Decision,
  until: Date | null = null,
): Promise<void> {
  await db.insert(moderationLog).values({
    at: d.now,
    actor: d.actor,
    targetUser: target,
    action,
    reason: d.reason,
    reportId: d.reportId ?? null,
    until,
  });
}

/**
 * Replaces the nick (and display name) with a generated one (#69); returns it, or null for an unknown user. With a
 * decision it is logged; `lockDays` > 0 also keeps typed nicks out for that long (D313), so the player cannot type
 * the old nick back at once.
 */
export async function resetNick(
  db: Db,
  userId: string,
  locale: NickLocale = 'uk',
  decision: Decision | null = null,
  lockDays = 0,
): Promise<string | null> {
  const nick = generateNick(locale);
  const now = decision?.now ?? new Date();
  const until = lockDays > 0 ? new Date(now.getTime() + lockDays * 86_400_000) : null;
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(users)
      .set({
        nick,
        name: nick,
        updatedAt: now,
        ...(until === null ? {} : { nickLockedUntil: until }),
      })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (rows.length === 0) return null;
    if (decision !== null) {
      await log(tx, userId, 'reset-nick', decision);
      if (until !== null) await log(tx, userId, 'lock-nick', decision, until);
    }
    return nick;
  });
}

/** D313: typed nicks are refused for `days` (0 lifts the lock). False for an unknown user. */
export async function lockNick(
  db: Db,
  userId: string,
  days: number,
  d: Decision,
): Promise<boolean> {
  const until = days > 0 ? new Date(d.now.getTime() + days * 86_400_000) : null;
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(users)
      .set({ nickLockedUntil: until })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (rows.length === 0) return false;
    await log(tx, userId, until === null ? 'unlock-nick' : 'lock-nick', d, until);
    return true;
  });
}

/**
 * D313: no joins, friend requests or invites for `days` (0 lifts it). Running seats are not taken away: a bot plays
 * an absent player (D67). A guest can start a new guest; the guest limit per address (#70) is what bounds that.
 */
export async function suspend(db: Db, userId: string, days: number, d: Decision): Promise<boolean> {
  const until = days > 0 ? new Date(d.now.getTime() + days * 86_400_000) : null;
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(users)
      .set({ suspendedUntil: until })
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    if (rows.length === 0) return false;
    await log(tx, userId, until === null ? 'unsuspend' : 'suspend', d, until);
    return true;
  });
}

export async function closeReport(
  db: Db,
  id: string,
  status: 'actioned' | 'dismissed',
  now: Date,
  decision: Omit<Decision, 'now' | 'reportId'> | null = null,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(reports)
      .set({ status, closedAt: now })
      .where(and(eq(reports.id, id), eq(reports.status, 'open')))
      .returning({ id: reports.id, target: reports.targetUser });
    const row = rows[0];
    if (row === undefined) return false;
    // Logged also when the reported player is gone (the row keeps the report id).
    if (decision !== null)
      await log(tx, row.target, 'close-report', {
        ...decision,
        reason: `${status}: ${decision.reason}`,
        reportId: id,
        now,
      });
    return true;
  });
}

export interface LogRow {
  readonly at: string;
  readonly actor: string;
  readonly action: string;
  readonly reason: string;
  readonly reportId: string | null;
  readonly until: string | null;
}

/** The decisions about one player, newest first (an appeal is answered from this). */
export async function decisionsAbout(db: Db, userId: string): Promise<LogRow[]> {
  const rows = await db
    .select()
    .from(moderationLog)
    .where(eq(moderationLog.targetUser, userId))
    .orderBy(desc(moderationLog.at));
  return rows.map((r) => ({
    at: r.at.toISOString(),
    actor: r.actor,
    action: r.action,
    reason: r.reason,
    reportId: r.reportId,
    until: r.until?.toISOString() ?? null,
  }));
}
