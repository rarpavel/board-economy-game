/**
 * Support by email (safety audit r1 H5, D321): find a player, give a copy of their data, delete them on request. The
 * operator runs these from `scripts/support.ts`; docs/ops/support.md has the reply templates. `exportUser` also
 * answers the player's own «Завантажити мої дані» (export-http.ts, D338), so everything it returns is player-facing:
 * a new column or table goes into the copy only through EXPORT_COVERAGE, on purpose.
 */
import { and, asc, eq, ilike, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import {
  accounts,
  analyticsEvents,
  blocks,
  checkouts,
  entitlements,
  friendRequests,
  friendships,
  invites,
  leagueWeekSummaries,
  matchResults,
  matchSeats,
  matches,
  moderationLog,
  pushLog,
  pushPrefs,
  pushSubscriptions,
  reports,
  sessions,
  skinTrials,
  skinWants,
  userAchievementSets,
  userAchievements,
  userAppearance,
  userLedger,
  userProgress,
  userWeeklyGoals,
  users,
} from '../db/schema.ts';
import { DELETION_GRACE_MS } from './account-http.ts';
import { deleteEventsOf, pidKeyFromEnv, userPid } from '../analytics/analytics.ts';
import { ageCodeOf, dropAgeCodes, userOfAgeCode } from './age-code.ts';
import { deleteUsersIn, type Tx } from './delete.ts';
import { isMinor } from './minor.ts';

export interface FoundUser {
  readonly id: string;
  readonly nick: string;
  readonly tag: number | null;
  readonly guest: boolean;
  readonly createdAt: Date;
  readonly lastSeenAt: Date | null;
}

/** How many rows `findUsers` lists at most (a nick alone can match many players). */
export const FIND_LIMIT = 20;

/**
 * `who` is an email, `nick#1234` (the tag the player sees next to the nick), a friend code, a user id, or a nick
 * alone. Nick matching ignores case. `AGE-…` is a code from «Вказано не той вік» (D1080) and finds only its player.
 */
export async function findUsers(db: Db, who: string, now: Date = new Date()): Promise<FoundUser[]> {
  const ageCode = ageCodeOf(who);
  const byCode = ageCode === null ? null : await userOfAgeCode(db, ageCode, now);
  if (ageCode !== null && byCode === null) return [];
  const q = byCode ?? who.trim();
  const tagged = /^(.+)#(\d{1,4})$/u.exec(q);
  const where =
    byCode !== null
      ? eq(users.id, byCode)
      : q.includes('@')
        ? eq(sql`lower(${users.email})`, q.toLowerCase())
        : tagged !== null
          ? and(ilike(users.nick, escapeLike(tagged[1] ?? '')), eq(users.tag, Number(tagged[2])))
          : or(
              eq(users.id, q),
              eq(users.friendCode, q.toUpperCase()),
              ilike(users.nick, escapeLike(q)),
            );
  return db
    .select({
      id: users.id,
      nick: users.nick,
      tag: users.tag,
      guest: users.isAnonymous,
      createdAt: users.createdAt,
      lastSeenAt: users.lastSeenAt,
    })
    .from(users)
    .where(where)
    .orderBy(asc(users.createdAt))
    .limit(FIND_LIMIT);
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/gu, (c) => `\\${c}`);
}

/**
 * Every table that points at a user, and how the export covers it (D321): `export` = the player's rows are in the
 * copy (secrets and other players' data left out field by field), otherwise why it is left out. A new per-user table
 * fails support-coverage.test.ts until it is named here. `analytics_events` has no user column (only the pid, D766), so
 * the test cannot see it: `statistics` of `exportUser` covers it.
 */
export const EXPORT_COVERAGE: Readonly<Record<string, string>> = {
  accounts: 'export: provider and date (no password, no provider tokens)',
  sessions: 'export: created, expires, IP address and user agent of the first 30 days (no token)',
  match_seats: 'export: match, seat, turns (no seat-token or device hash)',
  match_results: 'export',
  user_progress: 'export',
  user_appearance: 'export',
  user_achievements: 'export',
  user_achievement_sets: 'export (a friend-keyed set, S08, by number instead of the friend id)',
  user_weekly_goals: 'export',
  league_week_summaries: 'export',
  user_ledger: 'export',
  entitlements: 'export',
  checkouts: 'export: item, status, country, waiver (no provider session id)',
  skin_wants: 'export',
  skin_trials: 'export',
  push_subscriptions: 'export: dates (no endpoint or keys)',
  push_prefs: 'export',
  push_log: 'export: kind and time',
  friendships: 'export: a count (the other side is another player)',
  friend_requests: 'export: counts sent and received (the other side is another player)',
  blocks: "export: a count of the player's own blocks (blocks of the player protect others)",
  invites: 'export: counts sent and received (the other side is another player)',
  reports:
    "export: the player's own reports, kind and time (reports about the player protect the reporter)",
  moderation_log:
    'export: decisions about the player, action, time, end and nick rule (no operator text, no closed reports: they name reporters)',
  skin_trial_tokens: 'left out: single-use secrets for one solo match',
};

/** Sets keyed by another player's id (S08 «matches with a friend»): a friend is in the copy only as a number. */
const FRIEND_KEYED_SETS: ReadonlySet<string> = new Set(['S08']);

/**
 * Safety audit r3 L1 (D432): the copy shows friends only as numbers, so a set keyed by a friend's id gets «friend N»
 * keys instead, in a stable order.
 */
function withoutFriendIds<T extends { readonly achId: string; readonly key: string }>(
  rows: readonly T[],
): T[] {
  const seen = new Map<string, number>();
  return [...rows]
    .sort((a, b) =>
      a.achId === b.achId ? a.key.localeCompare(b.key) : a.achId.localeCompare(b.achId),
    )
    .map((r) => {
      if (!FRIEND_KEYED_SETS.has(r.achId)) return r;
      const n = (seen.get(r.achId) ?? 0) + 1;
      seen.set(r.achId, n);
      return { ...r, key: `friend ${n}` };
    });
}

/** A copy of what the game keeps about the player (GDPR access), as EXPORT_COVERAGE says. Null when there is no such user. */
export async function exportUser(db: Db, userId: string): Promise<Record<string, unknown> | null> {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  if (u === undefined) return null;
  const count = async (q: Promise<{ n: number }[]>): Promise<number> => (await q)[0]?.n ?? 0;
  const n = sql<number>`count(*)::int`;
  const key = pidKeyFromEnv();
  return {
    exportedAt: new Date().toISOString(),
    // A guest's address is a placeholder that never receives mail.
    account: { ...u, email: u.isAnonymous ? null : u.email },
    logins: await db
      .select({ provider: accounts.providerId, createdAt: accounts.createdAt })
      .from(accounts)
      .where(eq(accounts.userId, userId)),
    sessions: await db
      .select({
        createdAt: sessions.createdAt,
        expiresAt: sessions.expiresAt,
        ipAddress: sessions.ipAddress,
        userAgent: sessions.userAgent,
      })
      .from(sessions)
      .where(eq(sessions.userId, userId)),
    progress: await db.select().from(userProgress).where(eq(userProgress.userId, userId)),
    appearance: await db.select().from(userAppearance).where(eq(userAppearance.userId, userId)),
    achievements: await db
      .select()
      .from(userAchievements)
      .where(eq(userAchievements.userId, userId)),
    achievementSets: withoutFriendIds(
      await db.select().from(userAchievementSets).where(eq(userAchievementSets.userId, userId)),
    ),
    weeklyGoals: await db.select().from(userWeeklyGoals).where(eq(userWeeklyGoals.userId, userId)),
    league: await db
      .select()
      .from(leagueWeekSummaries)
      .where(eq(leagueWeekSummaries.userId, userId)),
    tips: await db.select().from(userLedger).where(eq(userLedger.userId, userId)),
    purchases: await db
      .select({
        itemId: entitlements.itemId,
        source: entitlements.source,
        platform: entitlements.platform,
        status: entitlements.status,
        createdAt: entitlements.createdAt,
        revokedAt: entitlements.revokedAt,
      })
      .from(entitlements)
      .where(eq(entitlements.userId, userId)),
    checkouts: await db
      .select({
        itemId: checkouts.itemId,
        provider: checkouts.provider,
        status: checkouts.status,
        country: checkouts.country,
        waiverShown: checkouts.waiverShown,
        waiverAcceptedAt: checkouts.waiverAcceptedAt,
        createdAt: checkouts.createdAt,
        closedAt: checkouts.closedAt,
      })
      .from(checkouts)
      .where(eq(checkouts.userId, userId)),
    skinWishes: await db.select().from(skinWants).where(eq(skinWants.userId, userId)),
    skinTrials: await db.select().from(skinTrials).where(eq(skinTrials.userId, userId)),
    pushDevices: await db
      .select({
        createdAt: pushSubscriptions.createdAt,
        lastOkAt: pushSubscriptions.lastOkAt,
      })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId)),
    pushSettings: await db.select().from(pushPrefs).where(eq(pushPrefs.userId, userId)),
    pushSent: await db
      .select({ kind: pushLog.kind, sentAt: pushLog.sentAt })
      .from(pushLog)
      .where(eq(pushLog.userId, userId)),
    matches: await db
      .select({
        matchId: matchSeats.matchId,
        seat: matchSeats.seat,
        turnsTotal: matchSeats.turnsTotal,
        turnsSubstituted: matchSeats.turnsSubstituted,
      })
      .from(matchSeats)
      .where(eq(matchSeats.userId, userId)),
    results: await db
      .select({
        matchId: matchResults.matchId,
        place: matchResults.place,
        xp: matchResults.xp,
        leaguePoints: matchResults.leaguePoints,
        finishedAt: matchResults.finishedAt,
      })
      .from(matchResults)
      .where(eq(matchResults.userId, userId)),
    reportsSent: await db
      .select({ kind: reports.kind, createdAt: reports.createdAt })
      .from(reports)
      .where(eq(reports.reporter, userId)),
    // Safety audit r2 M3 (D339): the decision, its end and the nick rule (D774) only. The operator's text can name who reported, and a
    // closed report is about the reporter's report, so neither is given.
    moderation: await db
      .select({
        at: moderationLog.at,
        action: moderationLog.action,
        until: moderationLog.until,
        rule: moderationLog.rule,
      })
      .from(moderationLog)
      .where(and(eq(moderationLog.targetUser, userId), ne(moderationLog.action, 'close-report'))),
    friends: await count(
      db
        .select({ n })
        .from(friendships)
        .where(or(eq(friendships.userLo, userId), eq(friendships.userHi, userId))),
    ),
    friendRequestsSent: await count(
      db.select({ n }).from(friendRequests).where(eq(friendRequests.fromUser, userId)),
    ),
    friendRequestsReceived: await count(
      db.select({ n }).from(friendRequests).where(eq(friendRequests.toUser, userId)),
    ),
    invitesSent: await count(db.select({ n }).from(invites).where(eq(invites.createdBy, userId))),
    invitesReceived: await count(db.select({ n }).from(invites).where(eq(invites.toUser, userId))),
    // D766: the player's own product events; `props` can hold another player's pseudonymous id, so it stays out.
    statistics:
      key === null
        ? []
        : await db
            .select({
              at: analyticsEvents.ts,
              event: analyticsEvents.name,
              platform: analyticsEvents.platform,
              appVersion: analyticsEvents.appVersion,
              locale: analyticsEvents.locale,
            })
            .from(analyticsEvents)
            .where(eq(analyticsEvents.userPid, userPid(userId, key)))
            .orderBy(asc(analyticsEvents.ts)),
    blocked: await count(db.select({ n }).from(blocks).where(eq(blocks.blocker, userId))),
  };
}

/**
 * Why `deleteUserNow` refused: the player holds a seat in a match that is not over (as the in-game delete answers
 * 409 inMatch: the room would write results for a deleted id at the end).
 */
export type DeleteNow = 'deleted' | 'missing' | 'inMatch';

async function inOpenMatch(db: Db, userId: string): Promise<boolean> {
  const [seat] = await db
    .select({ matchId: matchSeats.matchId })
    .from(matchSeats)
    .innerJoin(matches, eq(matches.id, matchSeats.matchId))
    .where(
      and(eq(matchSeats.userId, userId), inArray(matches.status, ['waiting', 'playing', 'paused'])),
    )
    .limit(1);
  return seat !== undefined;
}

/**
 * Deletes the player at once. Only for a child under 13 after the confirmation in docs/ops/support.md; any other
 * request by email goes through `scheduleDeletion` (safety audit r2 H2, D337).
 */
export async function deleteUserNow(db: Db, userId: string): Promise<DeleteNow> {
  if (await inOpenMatch(db, userId)) return 'inMatch';
  return (await db.transaction((tx) => deleteUsersIn(tx, [userId]))) === 1 ? 'deleted' : 'missing';
}

export type ScheduleDeletion =
  { readonly scheduled: Date } | { readonly refused: 'missing' | 'inMatch' | 'guest' };

/**
 * A deletion asked by email, as «Видалити акаунт» in the game (safety audit r2 H2, D337): `deletionAt` in 7 days,
 * every session ends, and the player can cancel by signing in before then; the daily run deletes after. An
 * already scheduled deletion keeps its date.
 */
export async function scheduleDeletion(
  db: Db,
  userId: string,
  now: Date,
): Promise<ScheduleDeletion> {
  if (await inOpenMatch(db, userId)) return { refused: 'inMatch' };
  return db.transaction(async (tx) => {
    const [u] = await tx
      .select({ deletionAt: users.deletionAt, isAnonymous: users.isAnonymous })
      .from(users)
      .where(eq(users.id, userId))
      .for('update');
    if (u === undefined) return { refused: 'missing' };
    // A guest cannot sign in again to cancel (the game deletes a guest at once too); support.md: in the game.
    if (u.isAnonymous === true) return { refused: 'guest' };
    if (u.deletionAt !== null) return { scheduled: u.deletionAt };
    const scheduled = new Date(now.getTime() + DELETION_GRACE_MS);
    await tx
      .update(users)
      .set({ deletionAt: scheduled })
      .where(and(eq(users.id, userId), isNull(users.deletionAt)));
    await tx.delete(sessions).where(eq(sessions.userId, userId));
    return { scheduled };
  });
}

export type AgeCorrection =
  'corrected' | 'missing' | 'guest' | 'notMinor' | 'already' | 'badCode' | 'email';

/** `moderation_log.action` of a corrected age: who and when, no letter and no birth date. */
const AGE_CORRECTED = 'correct-age';

/**
 * Who a wrong age is corrected for: a user id (the letter was confirmed from the account's own address), or a live code
 * from the game (D1080), the only way for a guest. A code is used up by the correction. `replay` repeats a logged
 * correction by id after a database restore, when its code is gone (docs/ops/disaster-recovery.md).
 */
async function ageTarget(tx: Tx, who: string, now: Date, replay: boolean) {
  const code = ageCodeOf(who);
  const userId = code === null ? who : await userOfAgeCode(tx, code, now);
  if (userId === null) return 'badCode';
  const [u] = await tx
    .select({
      id: users.id,
      minorUntil: users.minorUntil,
      isAnonymous: users.isAnonymous,
      emailVerified: users.emailVerified,
    })
    .from(users)
    .where(eq(users.id, userId))
    .for('update');
  if (u === undefined) return code === null ? 'missing' : 'badCode';
  if (code === null) return u.isAnonymous && !replay ? 'guest' : u;
  // Asked again under the lock: of two runs with one code the second finds it used.
  if ((await userOfAgeCode(tx, code, now)) !== u.id) return 'badCode';
  // An account with its own address is still confirmed from that address (D768), so a code alone is not enough.
  return !u.isAnonymous && u.emailVerified ? 'email' : u;
}

/**
 * Whether support must ask the player `who` (a user id) for a code: no address of their own to confirm from (a guest, or
 * a sign-in only through Google, Apple or Discord). The script refuses their id with it.
 */
export async function needsAgeCode(db: Db, who: string): Promise<boolean> {
  const [u] = await db
    .select({ isAnonymous: users.isAnonymous, emailVerified: users.emailVerified })
    .from(users)
    .where(eq(users.id, who));
  return u !== undefined && (u.isAnonymous || !u.emailVerified);
}

/**
 * D768 (GDPR art. 16): an adult who picked a wrong year at the age step leaves the 13–17 mode after a statement from the
 * account's own address, or a letter with a code from the game for a player without one (D1080, docs/ops/support.md,
 * template 7). Once per player: the log line follows a merge.
 */
export async function correctToAdult(
  db: Db,
  who: string,
  actor: string,
  now: Date,
  replay = false,
): Promise<AgeCorrection> {
  return db.transaction(async (tx) => {
    const u = await ageTarget(tx, who, now, replay);
    if (typeof u === 'string') return u;
    if (!isMinor(u, now)) return 'notMinor';
    const [before] = await tx
      .select({ id: moderationLog.id })
      .from(moderationLog)
      .where(and(eq(moderationLog.targetUser, u.id), eq(moderationLog.action, AGE_CORRECTED)))
      .limit(1);
    if (before !== undefined) return 'already';
    // The consent of the 13–17 time (if any) must not start counting now (D765).
    await tx
      .update(users)
      .set({ minorUntil: null, analyticsConsentAt: null, updatedAt: now })
      .where(eq(users.id, u.id));
    await deleteEventsOf(tx, [u.id]);
    await tx.insert(moderationLog).values({
      at: now,
      actor,
      targetUser: u.id,
      action: AGE_CORRECTED,
      reason:
        ageCodeOf(who) === null
          ? 'statement from the account email'
          : 'statement with a code from the game',
    });
    await dropAgeCodes(tx, [u.id]);
    return 'corrected';
  });
}

export type TeenCorrection =
  | 'corrected'
  | 'missing'
  | 'guest'
  | 'badCode'
  | 'email'
  | 'badMonth'
  | 'under13'
  | 'adult'
  | 'already';

/**
 * D1081: the other way, a 13–17 player the game takes for an adult. `birth` is `YYYY-MM`; only the month the 13–17 mode
 * ends is stored, as the age step does. It only adds protection, so it has no «once»; a player already in the mode keeps
 * their month.
 */
export async function correctToTeen(
  db: Db,
  who: string,
  birth: string,
  now: Date,
  replay = false,
): Promise<TeenCorrection> {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(birth);
  if (m === null) return 'badMonth';
  // The first day of the month after the birth month, `years` later (client onboarding/age.ts).
  const reached = (years: number): Date =>
    new Date(Date.UTC(Number(m[1]) + years, Number(m[2]), 1));
  if (reached(13) > now) return 'under13';
  const minorUntil = reached(18);
  if (minorUntil <= now) return 'adult';
  return db.transaction(async (tx) => {
    const u = await ageTarget(tx, who, now, replay);
    if (typeof u === 'string') return u;
    if (isMinor(u, now)) return 'already';
    await tx
      .update(users)
      .set({ minorUntil, showOnline: false, analyticsConsentAt: null, updatedAt: now })
      .where(eq(users.id, u.id));
    // З824: nothing is collected from 13–17, so what the «adult» sent goes too.
    await deleteEventsOf(tx, [u.id]);
    await dropAgeCodes(tx, [u.id]);
    return 'corrected';
  });
}
