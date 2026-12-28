/**
 * Moderation of reports (#110 decision 5; safety audit r1 H2, D313): list open reports, replace or lock a nick,
 * suspend an account, close a report. Every decision writes a `moderation_log` row (who, when, whom, what, why, which
 * report), so an appeal to the support address can be answered.
 */
import { and, asc, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import {
  friendRequests,
  friendships,
  matchSeats,
  moderationLog,
  reports,
  users,
} from '../db/schema.ts';
import { generateNick, type NickLocale } from '../auth/nick.ts';

export interface Decision {
  /** The operator's name as typed (one person today). */
  readonly actor: string;
  readonly reason: string;
  readonly reportId?: string | null;
  /** D774: which nick rule a `reset-nick` answers; the player reads it (`reason` is the operator's own note). */
  readonly rule?: NickRule;
  readonly now: Date;
}

/** The nickname rules of the Terms (§5): insults and threats, others' names and brands, ads, posing as the staff. */
export const NICK_RULES = ['insult', 'name', 'ad', 'staff', 'other'] as const;
export type NickRule = (typeof NICK_RULES)[number];

export interface OpenReport {
  readonly id: string;
  readonly createdAt: string;
  readonly kind: string;
  readonly targetUser: string | null;
  readonly targetNick: string;
  readonly currentNick: string | null;
  readonly matchId: string | null;
  /** Who reported (null once that account is gone). */
  readonly reporter: string | null;
  /**
   * Safety audit r1 M1 (D322): the reporter and the target share a match, a friend request or a friendship. A report
   * with no such link is kept but marked, so a pile of reports from strangers does not bury a real one.
   */
  readonly linked: boolean;
}

/** One target with its open reports, most reported first (D322). */
export interface ReportGroup {
  readonly targetUser: string | null;
  readonly reports: readonly OpenReport[];
  /** Distinct reporters with a link to the target. */
  readonly linkedReporters: number;
  readonly reporters: number;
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
      reporter: reports.reporter,
      linked: sql<boolean>`(
        exists (select 1 from ${matchSeats} a join ${matchSeats} b on a.match_id = b.match_id
                where a.user_id = ${reports.reporter} and b.user_id = ${reports.targetUser})
        or exists (select 1 from ${friendRequests} q
                   where (q.from_user = ${reports.reporter} and q.to_user = ${reports.targetUser})
                      or (q.from_user = ${reports.targetUser} and q.to_user = ${reports.reporter}))
        or exists (select 1 from ${friendships} f
                   where f.user_lo = least(${reports.reporter} collate "C", ${reports.targetUser} collate "C")
                     and f.user_hi = greatest(${reports.reporter} collate "C", ${reports.targetUser} collate "C")))`,
    })
    .from(reports)
    .leftJoin(users, eq(users.id, reports.targetUser))
    .where(eq(reports.status, 'open'))
    .orderBy(asc(reports.createdAt));
  return rows.map((r) => ({
    ...r,
    linked: r.linked === true,
    createdAt: r.createdAt.toISOString(),
  }));
}

/**
 * D322: open reports by target. Targets with more linked reporters come first, then more reporters, then the
 * oldest report; within a target the reports stay oldest first.
 */
export function groupByTarget(list: readonly OpenReport[]): ReportGroup[] {
  const byTarget = new Map<string, OpenReport[]>();
  for (const r of list) {
    const key = r.targetUser ?? `deleted:${r.id}`;
    const group = byTarget.get(key);
    if (group === undefined) byTarget.set(key, [r]);
    else group.push(r);
  }
  const groups = [...byTarget.values()].map((rs) => {
    const linked = new Set(rs.filter((r) => r.linked).map((r) => r.reporter ?? r.id));
    const all = new Set(rs.map((r) => r.reporter ?? r.id));
    return {
      targetUser: rs[0]?.targetUser ?? null,
      reports: rs,
      linkedReporters: linked.size,
      reporters: all.size,
    };
  });
  return groups.sort(
    (a, b) =>
      b.linkedReporters - a.linkedReporters ||
      b.reporters - a.reporters ||
      (a.reports[0]?.createdAt ?? '').localeCompare(b.reports[0]?.createdAt ?? ''),
  );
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
    rule: action === 'reset-nick' ? (d.rule ?? null) : null,
  });
}

/**
 * Safety audit r2 M2 (D340): days a `reset-nick` from the CLI locks typed nicks unless the operator says otherwise
 * (`--lock 0` for an honest mistake), so the same nick cannot come back with the next request.
 */
export const RESET_NICK_LOCK_DAYS = 7;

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
        // D340: a longer lock already set (lock-nick, an earlier --lock 30) stays as it is.
        ...(until === null
          ? {}
          : { nickLockedUntil: sql`greatest(${users.nickLockedUntil}, ${until})` }),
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
    // D430: the nick of a player who deleted themselves stayed only for this decision.
    if (row.target === null)
      await tx.update(reports).set({ targetNick: '' }).where(eq(reports.id, id));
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
  /** D774: the nick rule the player was told; null for the other actions and older rows. */
  readonly rule: string | null;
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
    rule: r.rule,
  }));
}

/** D335: the player is told for this long after moderation replaced the nick. */
export const NICK_REPLACED_NOTICE_MS = 30 * 86_400_000;

/** D335, D774: when and by which rule moderation last replaced this nick, within NICK_REPLACED_NOTICE_MS; else null. */
export async function nickReplacement(
  db: Db,
  userId: string,
  now: Date,
): Promise<{ readonly at: Date; readonly rule: NickRule } | null> {
  const [row] = await db
    .select({ at: moderationLog.at, rule: moderationLog.rule })
    .from(moderationLog)
    .where(
      and(
        eq(moderationLog.targetUser, userId),
        eq(moderationLog.action, 'reset-nick'),
        gt(moderationLog.at, new Date(now.getTime() - NICK_REPLACED_NOTICE_MS)),
      ),
    )
    .orderBy(desc(moderationLog.at))
    .limit(1);
  if (row === undefined) return null;
  return { at: row.at, rule: NICK_RULES.find((r) => r === row.rule) ?? 'other' };
}

export async function nickReplacedAt(db: Db, userId: string, now: Date): Promise<Date | null> {
  return (await nickReplacement(db, userId, now))?.at ?? null;
}

/** D770: the reporter sees the outcome of a report for this long after it was closed. */
export const REPORT_OUTCOME_NOTICE_MS = 30 * 86_400_000;

/** Which rule a suspension answers, for the player; never who reported, how many did or what the operator typed. */
export type SuspensionReason = 'nick' | 'contact' | 'behavior' | 'other';

const REASON_OF: Readonly<Record<string, SuspensionReason>> = {
  nick: 'nick',
  request: 'contact',
  invite: 'contact',
  behavior: 'behavior',
};

export interface ModerationNotices {
  readonly suspension?: { readonly until: string; readonly reason: SuspensionReason };
  readonly reportOutcome?: { readonly at: string; readonly status: 'actioned' | 'dismissed' };
}

/** D769, D770: what moderation decided that concerns this player: their own suspension and their last closed report. */
export async function moderationNotices(
  db: Db,
  userId: string,
  now: Date,
): Promise<ModerationNotices> {
  const [u] = await db
    .select({ until: users.suspendedUntil })
    .from(users)
    .where(eq(users.id, userId));
  const until = u?.until != null && u.until > now ? u.until : null;
  const [decision] =
    until === null
      ? []
      : await db
          .select({ kind: reports.kind })
          .from(moderationLog)
          .leftJoin(reports, eq(reports.id, moderationLog.reportId))
          // The decision that set this end: after a merge the log may hold another, shorter suspension too.
          .where(
            and(
              eq(moderationLog.targetUser, userId),
              eq(moderationLog.action, 'suspend'),
              eq(moderationLog.until, until),
            ),
          )
          .orderBy(desc(moderationLog.at))
          .limit(1);
  const [closed] = await db
    .select({ at: reports.closedAt, status: reports.status })
    .from(reports)
    .where(
      and(
        eq(reports.reporter, userId),
        inArray(reports.status, ['actioned', 'dismissed']),
        gt(reports.closedAt, new Date(now.getTime() - REPORT_OUTCOME_NOTICE_MS)),
      ),
    )
    .orderBy(desc(reports.closedAt))
    .limit(1);
  return {
    ...(until === null
      ? {}
      : {
          suspension: {
            until: until.toISOString(),
            reason: REASON_OF[decision?.kind ?? ''] ?? 'other',
          },
        }),
    ...(closed?.at == null
      ? {}
      : {
          reportOutcome: {
            at: closed.at.toISOString(),
            status: closed.status === 'actioned' ? ('actioned' as const) : ('dismissed' as const),
          },
        }),
  };
}
