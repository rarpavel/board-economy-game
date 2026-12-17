/** Moderation of reports (#110 decision 5): list open reports, replace a nick, close a report. */
import { and, asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { reports, users } from '../db/schema.ts';
import { generateNick, type NickLocale } from '../auth/nick.ts';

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

/** Replaces the nick (and display name) with a generated one (#69); returns it, or null for an unknown user. */
export async function resetNick(
  db: Db,
  userId: string,
  locale: NickLocale = 'uk',
): Promise<string | null> {
  const nick = generateNick(locale);
  const rows = await db
    .update(users)
    .set({ nick, name: nick, updatedAt: new Date() })
    .where(eq(users.id, userId))
    .returning({ id: users.id });
  return rows.length === 0 ? null : nick;
}

export async function closeReport(
  db: Db,
  id: string,
  status: 'actioned' | 'dismissed',
  now: Date,
): Promise<boolean> {
  const rows = await db
    .update(reports)
    .set({ status, closedAt: now })
    .where(and(eq(reports.id, id), eq(reports.status, 'open')))
    .returning({ id: reports.id });
  return rows.length > 0;
}
