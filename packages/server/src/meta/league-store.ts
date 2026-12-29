/**
 * #115 league reads (decision 4: computed on read from `match_results` by `(user_id, finished_at)`), and the summary
 * of the last finished week, written on the first read after it (decision 5).
 */
import { and, eq, gte, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import { nextLocalMonday } from '../accounts/time-zone.ts';
import type { Db } from '../db/client.ts';
import { friendships, leagueWeekSummaries, matchResults, users } from '../db/schema.ts';
import { blockedAmong } from '../friends/friends.ts';
import { rankWeek, type LeagueMatch, type WeekRow } from './league.ts';
import { zoneOf } from './goals-store.ts';
import { weekKey } from './time.ts';
import { LeagueSkipWhy } from '@rollisle/protocol';
import type { LeagueSkip } from './xp.ts';

type Exec = Pick<Db, 'insert' | 'update' | 'select'>;

/**
 * The player and their friends (friendships are mutual by construction, #110). A block removes the friendship; a
 * block that raced an accept still hides the other player.
 */
async function circleOf(db: Exec, userId: string): Promise<string[]> {
  const rows = await db
    .select({ lo: friendships.userLo, hi: friendships.userHi })
    .from(friendships)
    .where(or(eq(friendships.userLo, userId), eq(friendships.userHi, userId)));
  const friends = rows.map((r) => (r.lo === userId ? r.hi : r.lo));
  const blocked = new Set(await blockedAmong(db, userId, friends));
  return [userId, ...friends.filter((id) => !blocked.has(id))];
}

/** The local week containing `at` in `zone`: [Monday 00:00, next Monday 00:00). */
export function weekWindow(at: Date, zone: string): { start: Date; end: Date; key: string } {
  const end = nextLocalMonday(at, zone);
  // 8 days before the next Monday is the Sunday before this week's Monday (± a DST hour): its next Monday is ours.
  const start = nextLocalMonday(new Date(end.getTime() - 8 * 86_400_000), zone);
  return { start, end, key: weekKey(at, zone) };
}

async function rankIn(
  db: Exec,
  userIds: readonly string[],
  start: Date,
  end: Date,
): Promise<WeekRow[]> {
  const rows = await db
    .select({
      userId: matchResults.userId,
      points: matchResults.leaguePoints,
      win: matchResults.countedWin,
      finishedAt: matchResults.finishedAt,
      home: sql<boolean>`coalesce((${matchResults.xpBreakdown} ->> 'home')::boolean, false)`,
    })
    .from(matchResults)
    .where(
      and(
        inArray(matchResults.userId, [...userIds]),
        gte(matchResults.finishedAt, start),
        lt(matchResults.finishedAt, end),
        isNotNull(matchResults.leaguePoints),
      ),
    );
  const matches: LeagueMatch[] = rows.flatMap((r) =>
    r.userId === null || r.points === null || r.finishedAt === null
      ? []
      : [
          {
            userId: r.userId,
            points: r.points,
            win: r.win,
            finishedAt: r.finishedAt,
            home: r.home,
          },
        ],
  );
  return rankWeek(userIds, matches);
}

async function nicks(db: Exec, ids: readonly string[]): Promise<Map<string, string>> {
  const rows = await db
    .select({ id: users.id, nick: users.nick })
    .from(users)
    .where(inArray(users.id, [...ids]));
  return new Map(rows.map((r) => [r.id, r.nick ?? '']));
}

export interface LeagueRow {
  readonly userId: string;
  readonly nick: string;
  readonly place: number;
  readonly me: boolean;
  /** «Тиждень»: best-5 points; «Весь час»: wins. */
  readonly points: number;
  readonly wins: number;
  readonly matches: number;
}

export interface LeagueView {
  readonly tab: 'week' | 'all';
  readonly rows: readonly LeagueRow[];
  /** D77: a guest sees only their own row and the call to link a login. */
  readonly linkToCompete: boolean;
  /** «Тиждень»: next Monday 00:00 in the viewer's zone. */
  readonly resetsAt: string | null;
}

/** `GET /api/league?tab=week|all`. Everyone in the viewer's table is measured over the viewer's week (D184). */
export async function leagueOf(
  db: Exec,
  userId: string,
  guest: boolean,
  tab: 'week' | 'all',
  now: Date,
): Promise<LeagueView> {
  const circle = guest ? [userId] : await circleOf(db, userId);
  const names = await nicks(db, circle);
  const view = (rows: readonly Omit<LeagueRow, 'nick' | 'me'>[], resetsAt: string | null) => ({
    tab,
    rows: rows.map((r) => ({ ...r, nick: names.get(r.userId) ?? '', me: r.userId === userId })),
    linkToCompete: guest,
    resetsAt,
  });
  if (tab === 'week') {
    const { start, end } = weekWindow(now, await zoneOf(db, userId, now));
    const ranked = await rankIn(db, circle, start, end);
    return view(
      ranked.map((r) => ({
        userId: r.userId,
        place: r.place,
        points: r.points,
        wins: r.wins,
        matches: r.matches,
      })),
      end.toISOString(),
    );
  }
  // M13: wins in league matches, with the count of such matches.
  const totals = await db
    .select({
      userId: matchResults.userId,
      wins: sql<number>`count(*) filter (where ${matchResults.countedWin})::int`,
      matches: sql<number>`count(*)::int`,
    })
    .from(matchResults)
    .where(and(inArray(matchResults.userId, circle), isNotNull(matchResults.leaguePoints)))
    .groupBy(matchResults.userId);
  const rows = circle
    .map((id) => {
      const t = totals.find((x) => x.userId === id);
      return { userId: id, wins: t?.wins ?? 0, matches: t?.matches ?? 0 };
    })
    .sort((a, b) => b.wins - a.wins || a.matches - b.matches || (a.userId < b.userId ? -1 : 1));
  return view(
    rows.map((r, i) => ({ ...r, place: i + 1, points: r.wins })),
    null,
  );
}

export interface SummaryCard {
  readonly week: string;
  readonly top3: boolean;
  /** Only for the top 3 (D202). */
  readonly place: number | null;
  readonly points: number | null;
  readonly matches: number;
}

/**
 * Decision 5: the card of the last finished week, written on the first read after it; null after a week without
 * league matches or once seen.
 */
export async function summaryOf(db: Exec, userId: string, now: Date): Promise<SummaryCard | null> {
  const zone = await zoneOf(db, userId, now);
  const current = weekWindow(now, zone);
  const last = weekWindow(new Date(current.start.getTime() - 86_400_000), zone);
  let [row] = await db
    .select()
    .from(leagueWeekSummaries)
    .where(and(eq(leagueWeekSummaries.userId, userId), eq(leagueWeekSummaries.weekKey, last.key)));
  if (row === undefined) {
    const ranked = await rankIn(db, await circleOf(db, userId), last.start, last.end);
    const me = ranked.find((r) => r.userId === userId);
    // A week without league matches writes nothing (most players, most weeks).
    if (me === undefined || me.matches === 0) return null;
    await db
      .insert(leagueWeekSummaries)
      .values({
        userId,
        weekKey: last.key,
        place: me.place,
        points: me.points,
        matches: me.matches,
        top3: me.matches > 0 && me.place <= 3,
      })
      .onConflictDoNothing();
    [row] = await db
      .select()
      .from(leagueWeekSummaries)
      .where(
        and(eq(leagueWeekSummaries.userId, userId), eq(leagueWeekSummaries.weekKey, last.key)),
      );
  }
  if (row === undefined || row.shownAt !== null || row.matches === 0) return null;
  return {
    week: row.weekKey,
    top3: row.top3,
    place: row.top3 ? row.place : null,
    points: row.top3 ? row.points : null,
    matches: row.matches,
  };
}

/** `POST /api/league/summary/seen { week }`: the card is shown once. */
export async function summarySeen(
  db: Exec,
  userId: string,
  week: string,
  now: Date,
): Promise<void> {
  await db
    .update(leagueWeekSummaries)
    .set({ shownAt: now })
    .where(
      and(
        eq(leagueWeekSummaries.userId, userId),
        eq(leagueWeekSummaries.weekKey, week),
        sql`${leagueWeekSummaries.shownAt} is null`,
      ),
    );
}

/**
 * Decision 7: the league points of each seat of a finished match, for the results line «Ліга: +N»; null while the
 * meta job has not written the match's results (it writes every seat in one transaction). З7: `skip` says why a
 * seat of a match with another human got none.
 */
export async function leaguePointsOfMatch(
  db: Pick<Db, 'select'>,
  matchId: string,
): Promise<
  | {
      seat: number;
      points: number | null;
      skip?: LeagueSkip | null;
      rewards?: MatchRewards;
      /** З910: the field achievements this match unlocked. */
      fields?: readonly string[];
      /** Retention audit r3 M1 (З269): no XP because a bot played over half of this seat's turns. */
      byBot?: true;
    }[]
  | null
> {
  const rows = await db
    .select({
      seat: matchResults.seat,
      points: matchResults.leaguePoints,
      skip: sql<string | null>`${matchResults.xpBreakdown} ->> 'leagueSkip'`,
      // g6 G3-H1: written by the meta job with the XP (worker.ts).
      gained: sql<unknown>`${matchResults.xpBreakdown} -> 'gained'`,
      levelTo: sql<unknown>`${matchResults.xpBreakdown} -> 'levelTo'`,
      unlocked: sql<unknown>`${matchResults.xpBreakdown} -> 'unlocked'`,
      fields: sql<unknown>`${matchResults.xpBreakdown} -> 'fields'`,
      zero: sql<string | null>`${matchResults.xpBreakdown} ->> 'zero'`,
    })
    .from(matchResults)
    .where(eq(matchResults.matchId, matchId));
  return rows.length === 0
    ? null
    : rows.map((r) => {
        const skip = asSkip(r.skip);
        const rewards = asRewards(r.gained, r.levelTo, r.unlocked);
        const fields = idsOf(r.fields);
        const byBot = r.zero === 'substituted' || r.zero === 'ownTurns';
        // Only with a reason or rewards: a seat without them keeps the shape `{ seat, points }`.
        return {
          seat: r.seat,
          points: r.points,
          ...(skip === null ? {} : { skip }),
          ...(rewards === null ? {} : { rewards }),
          ...(fields.length === 0 ? {} : { fields }),
          ...(byBot ? { byBot: true as const } : {}),
        };
      });
}

const SKIPS: readonly LeagueSkip[] = LeagueSkipWhy.options;
const asSkip = (v: string | null): LeagueSkip | null => SKIPS.find((s) => s === v) ?? null;

/** g6 G3-H1: what a finished match gave a seat (the results screen): XP with the goals, a new level, new achievements. */
export interface MatchRewards {
  readonly xp: number;
  /** The level reached by this match; null when the level stayed. */
  readonly level: number | null;
  /** Achievement ids unlocked by this match. */
  readonly unlocked: readonly string[];
}

const ACH_ID = /^[A-Z]\d{2}$/;

const idsOf = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string' && ACH_ID.test(id)) : [];

function asRewards(gained: unknown, levelTo: unknown, unlocked: unknown): MatchRewards | null {
  if (typeof gained !== 'number' || !Number.isSafeInteger(gained) || gained <= 0) return null;
  return {
    xp: gained,
    level: typeof levelTo === 'number' && Number.isSafeInteger(levelTo) ? levelTo : null,
    unlocked: idsOf(unlocked),
  };
}
