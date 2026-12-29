/**
 * Retention rules (#122 decision 2, spec §16а, D88, D93): what is deleted and when. Each rule deletes in batches,
 * one statement or transaction per batch, and counts the same rows for the dry run. The terms are written for the
 * privacy policy in docs/privacy/retention.md; changing a term is a one-line edit here and there.
 *
 * Tables of features not built yet get their rule with their feature (analytics #100, invites #99, push #120 have theirs);
 * friend requests and reports (#110) have theirs below. `rate_limits` keeps its own prune (#70,
 * db/rate-limit-store.ts): its rows go a day after their window starts.
 */
import { sql, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { clearLeftBehind, countLeftBehind } from '../analytics/analytics.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import { GUEST_TTL_MS } from '../auth/guest-cleanup.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Full journal and snapshot of a match, after it finished or was abandoned (D93). */
export const JOURNAL_KEEP_MS = 30 * DAY_MS;
/** Expired sessions and verification values (session transfer codes, #94) stay a day for support. */
export const EXPIRED_KEEP_MS = DAY_MS;
/** #110: decided or expired friend requests stay 30 days (the 14-day decline cooldown reads them). */
export const FRIEND_REQUEST_KEEP_MS = 30 * DAY_MS;
/** #110: closed reports stay 12 months, undecided ones 12 months from the report (D1303; placeholder until the lawyer, #123). */
export const REPORT_KEEP_MONTHS = 12;
/** A guest with matches, inactive this many months, is deleted like an account (прийнято за дорученням Pasha). */
export const INACTIVE_GUEST_MONTHS = 13;

/** Run order: the match data the privacy promise is about first, so a backlog elsewhere cannot starve it. */
export const RETENTION_RULES = [
  'snapshots',
  'journal',
  'expiredSessions',
  'expiredVerifications',
  'guestsWithoutMatches',
  'inactiveGuests',
  'deletedAccounts',
  'closedFriendRequests',
  'closedReports',
  'goneReportTargets',
  'oldModerationLog',
  'oldSkinTrials',
  'oldAnalyticsEvents',
  'statisticsOff',
  'oldInvites',
  'oldPushLog',
  'oldDeviceHashes',
  'sessionDevices',
  'pushUserAgents',
  'googleTokens',
  'pastMinorUntil',
  'oldDeletedUsers',
] as const;
export type RetentionRuleName = (typeof RETENTION_RULES)[number];

export interface RetentionRule {
  readonly name: RetentionRuleName;
  /** Rows the rule would delete as of `now` (dry run). */
  count(db: Db, now: Date): Promise<number>;
  /** Deletes at most `limit` rows as of `now` in one transaction; returns how many went. */
  deleteBatch(db: Db, now: Date, limit: number): Promise<number>;
  /** Rows past the term that the rule keeps on purpose (a match without its summary yet). */
  blocked?(db: Db, now: Date): Promise<number>;
}

const before = (now: Date, ms: number): Date => new Date(now.getTime() - ms);

/** The same day `months` earlier, clamped to the end of a shorter month (31 March − 1 month = 28/29 February). */
function monthsBefore(now: Date, months: number): Date {
  const total = now.getUTCFullYear() * 12 + now.getUTCMonth() - months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const d = new Date(now.getTime());
  d.setUTCFullYear(year, month, Math.min(now.getUTCDate(), lastDay));
  return d;
}

async function countOf(db: Db, query: SQL): Promise<number> {
  const r = await db.execute<{ n: number }>(sql`select count(*)::int as n from (${query}) q`);
  return r.rows[0]?.n ?? 0;
}

async function deleted(db: Db, statement: SQL): Promise<number> {
  const r = await db.execute(statement);
  return r.rowCount ?? 0;
}

/**
 * A match whose journal and snapshot may go (decision 3): over 30 days since it ended, and its summary is complete.
 * A finished match needs its `match_results` and no meta job still pending or failed; an abandoned match has no
 * summary beyond `matches` and `match_seats`.
 */
function strippable(now: Date): SQL {
  const cutoff = before(now, JOURNAL_KEEP_MS);
  return sql`m.status in ('finished', 'abandoned') and m.finished_at < ${cutoff}
    and (m.status = 'abandoned' or (
      exists (select 1 from match_results r where r.match_id = m.id)
      and not exists (select 1 from meta_jobs j where j.match_id = m.id and j.status <> 'done')))`;
}

const journalRows = (now: Date, limit: number | null): SQL =>
  sql`select j.match_id, j.seq from journal j join matches m on m.id = j.match_id
    where ${strippable(now)} ${limit === null ? sql`` : sql`limit ${limit}`}`;

const snapshotRows = (now: Date, limit: number | null): SQL =>
  sql`select s.match_id from snapshots s join matches m on m.id = s.match_id
    where ${strippable(now)} ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** Finished matches past the term that still wait for their summary: their journal is the only record. */
async function blockedMatches(db: Db, now: Date): Promise<number> {
  const cutoff = before(now, JOURNAL_KEEP_MS);
  return countOf(
    db,
    sql`select m.id from matches m
      where m.status = 'finished' and m.finished_at < ${cutoff}
        and (exists (select 1 from journal j where j.match_id = m.id)
          or exists (select 1 from snapshots s where s.match_id = m.id))
        and not (${strippable(now)})`,
  );
}

const closedRequests = (now: Date, limit: number | null): SQL =>
  sql`select id from friend_requests
    where coalesce(decided_at, expires_at) < ${before(now, FRIEND_REQUEST_KEEP_MS)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** D1303 (Pasha, 29.12): a report nobody decided goes as well, the same term after it was made. */
const closedReports = (now: Date, limit: number | null): SQL =>
  sql`select id from reports
    where case when status = 'open' then created_at else closed_at end
      < ${monthsBefore(now, REPORT_KEEP_MONTHS)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/**
 * Safety audit r3 M1 (D430): an open report on a player who deleted themselves keeps the nick for the decision, at
 * most this long from the report; then the nick goes (the row stays, as for any report).
 */
export const REPORT_GONE_TARGET_DAYS = 30;

const goneReportTargets = (now: Date, limit: number | null): SQL =>
  sql`select id from reports
    where status = 'open' and target_user is null and target_nick <> ''
      and created_at < ${before(now, REPORT_GONE_TARGET_DAYS * DAY_MS)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/**
 * Safety audit r2 M5 (D341): a moderation decision stays as long as a closed report (REPORT_KEEP_MONTHS), counted
 * from the decision or from the end of its lock or suspension, whichever is later. A corrected age (D768) stays while
 * its account does: it is what keeps the correction to once.
 */
const oldModerationLog = (now: Date, limit: number | null): SQL =>
  sql`select id from moderation_log
    where greatest(at, coalesce(until, at)) < ${monthsBefore(now, REPORT_KEEP_MONTHS)}
      and (action <> 'correct-age' or target_user is null)
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** #100 decision 8: raw product events 13 months (placeholder until the lawyer); day counters stay. */
export const ANALYTICS_KEEP_MONTHS = 13;

const oldAnalyticsEvents = (now: Date, limit: number | null): SQL =>
  sql`select id from analytics_events where ts < ${monthsBefore(now, ANALYTICS_KEEP_MONTHS)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** #99: an invite goes a day after it was used or expired. */
export const INVITE_KEEP_MS = DAY_MS;

const oldInvites = (now: Date, limit: number | null): SQL =>
  sql`select id from invites
    where coalesce(used_at, expires_at) < ${before(now, INVITE_KEEP_MS)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** #120: the push log only serves the day limits; rows go after 30 days (docs/privacy/retention.md). Subscriptions go with their user. */
export const PUSH_LOG_KEEP_MS = 30 * DAY_MS;

const oldPushLog = (now: Date, limit: number | null): SQL =>
  sql`select id from push_log where sent_at < ${before(now, PUSH_LOG_KEEP_MS)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/**
 * #119: trial counters are only needed for today (3 per skin per local day) and trial tokens for 10 minutes; both
 * go 2 days later (a local day ends at most 14 hours after its UTC date).
 */
export const SKIN_TRIAL_KEEP_MS = 2 * 24 * 60 * 60_000;

const oldSkinTrials = (now: Date, limit: number | null): SQL =>
  sql`select user_id, item_id, day from skin_trials
    where day < ${before(now, SKIN_TRIAL_KEEP_MS).toISOString().slice(0, 10)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** D88 (#69): a guest that never sat in a match goes 7 days after it was created; sessions cascade. */
const staleGuests = (now: Date, limit: number | null): SQL =>
  sql`select u.id from users u
    where u.is_anonymous and u.created_at < ${before(now, GUEST_TTL_MS)}
      and not exists (select 1 from match_seats ms where ms.user_id = u.id)
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/**
 * A guest with matches whose last sign of life (the user row, a session, a match it sat in) is older than the term.
 * A guest cannot sign in again once its sessions are gone, so this only clears what nobody can reach.
 */
const inactiveGuests = (now: Date, limit: number | null): SQL =>
  sql`select u.id from users u
    where u.is_anonymous
      and exists (select 1 from match_seats ms where ms.user_id = u.id)
      and greatest(
        u.created_at,
        u.updated_at,
        (select max(s.updated_at) from sessions s where s.user_id = u.id),
        (select max(greatest(m.created_at, m.finished_at)) from match_seats ms
          join matches m on m.id = ms.match_id where ms.user_id = u.id)
      ) < ${monthsBefore(now, INACTIVE_GUEST_MONTHS)}
    order by u.created_at
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/**
 * #111 decision 5: the meta job clears a finished match's seat device hashes; one it never ran for (abandoned, or a
 * job that failed) loses them with the journal, 30 days after the end.
 */
const oldDeviceHashes = (now: Date, limit: number | null): SQL =>
  sql`select ms.match_id, ms.seat from match_seats ms join matches m on m.id = ms.match_id
    where ms.device_hash is not null and m.status in ('finished', 'abandoned')
      and m.finished_at < ${before(now, JOURNAL_KEEP_MS)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** З821: the IP address and browser of a session serve the first days after a sign-in; the session itself stays. */
export const SESSION_DEVICE_KEEP_MS = 30 * DAY_MS;

const sessionDevices = (now: Date, limit: number | null): SQL =>
  sql`select id from sessions
    where created_at < ${before(now, SESSION_DEVICE_KEEP_MS)}
      and (ip_address is not null or user_agent is not null)
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** З821: no longer written; empties what an older server version wrote. */
const pushUserAgents = (limit: number | null): SQL =>
  sql`select id from push_subscriptions where user_agent is not null
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** З821: no longer written; empties what an older server version wrote. Nothing reads them. */
const googleTokens = (limit: number | null): SQL =>
  sql`select id from accounts where provider_id = 'google'
      and num_nonnulls(access_token, refresh_token, id_token,
        access_token_expires_at, refresh_token_expires_at) > 0
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/**
 * З821: once the player is 18 the month has no use, except to void a statistics consent given before 18 (D765): such a
 * row keeps it until the player answers again.
 */
const minorPast = (now: Date): SQL =>
  sql`minor_until <= ${now.toISOString().slice(0, 10)}::date
    and (analytics_consent_at is null
      or analytics_consent_at >= minor_until::timestamp at time zone 'UTC')`;

const pastMinorUntil = (now: Date, limit: number | null): SQL =>
  sql`select id from users where ${minorPast(now)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/**
 * З830: the id of a deleted player is needed only while a backup from before the deletion exists. The oldest is a
 * monthly dump: 365 days in R2, 368 at most (scripts/backup.sh).
 */
export const DELETED_USER_KEEP_MS = 368 * DAY_MS;

const oldDeletedUsers = (now: Date, limit: number | null): SQL =>
  sql`select id from deleted_users where at < ${before(now, DELETED_USER_KEEP_MS)}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

/** #109: accounts whose «Видалити акаунт» undo window has passed. */
const deletedAccounts = (now: Date, limit: number | null): SQL =>
  sql`select id from users where deletion_at is not null and deletion_at <= ${now}
    ${limit === null ? sql`` : sql`limit ${limit}`}`;

export const RULES: readonly RetentionRule[] = [
  {
    name: 'snapshots',
    count: (db, now) => countOf(db, snapshotRows(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(db, sql`delete from snapshots where match_id in (${snapshotRows(now, limit)})`),
  },
  {
    // The only code path that deletes journal rows (decision 4; retention.db.test.ts checks the code base).
    name: 'journal',
    count: (db, now) => countOf(db, journalRows(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(db, sql`delete from journal where (match_id, seq) in (${journalRows(now, limit)})`),
    blocked: blockedMatches,
  },
  {
    name: 'expiredSessions',
    count: (db, now) =>
      countOf(db, sql`select id from sessions where expires_at < ${before(now, EXPIRED_KEEP_MS)}`),
    deleteBatch: (db, now, limit) =>
      deleted(
        db,
        sql`delete from sessions where id in (select id from sessions
          where expires_at < ${before(now, EXPIRED_KEEP_MS)} limit ${limit})`,
      ),
  },
  {
    name: 'expiredVerifications',
    count: (db, now) =>
      countOf(
        db,
        sql`select id from verifications where expires_at < ${before(now, EXPIRED_KEEP_MS)}`,
      ),
    deleteBatch: (db, now, limit) =>
      deleted(
        db,
        sql`delete from verifications where id in (select id from verifications
          where expires_at < ${before(now, EXPIRED_KEEP_MS)} limit ${limit})`,
      ),
  },
  {
    name: 'guestsWithoutMatches',
    count: (db, now) => countOf(db, staleGuests(now, null)),
    // Through the delete registry like any account (D341, D430): what other rows say about the guest goes too.
    deleteBatch: (db, now, limit) =>
      db.transaction(async (tx) => {
        const r = await tx.execute<{ id: string }>(
          sql`${staleGuests(now, limit)} for update of u skip locked`,
        );
        return deleteUsersIn(
          tx,
          r.rows.map((row) => row.id),
          'expired',
        );
      }),
  },
  {
    name: 'inactiveGuests',
    count: (db, now) => countOf(db, inactiveGuests(now, null)),
    // Like an account deletion (D90): the seat and result links go, the matches stay; sessions cascade.
    deleteBatch: (db, now, limit) =>
      db.transaction(async (tx) => {
        const r = await tx.execute<{ id: string }>(
          sql`${inactiveGuests(now, limit)} for update of u skip locked`,
        );
        return deleteUsersIn(
          tx,
          r.rows.map((row) => row.id),
          'expired',
        );
      }),
  },
  {
    // #109 decision 5: an account whose 7-day undo window passed is deleted for good.
    name: 'deletedAccounts',
    count: (db, now) => countOf(db, deletedAccounts(now, null)),
    deleteBatch: (db, now, limit) =>
      db.transaction(async (tx) => {
        const r = await tx.execute<{ id: string }>(
          sql`${deletedAccounts(now, limit)} for update skip locked`,
        );
        return deleteUsersIn(
          tx,
          r.rows.map((row) => row.id),
        );
      }),
  },
  {
    // #110: a request is closed when decided, or when its 14 days ran out without a decision.
    name: 'closedFriendRequests',
    count: (db, now) => countOf(db, closedRequests(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(db, sql`delete from friend_requests where id in (${closedRequests(now, limit)})`),
  },
  {
    name: 'closedReports',
    count: (db, now) => countOf(db, closedReports(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(db, sql`delete from reports where id in (${closedReports(now, limit)})`),
  },
  {
    name: 'goneReportTargets',
    count: (db, now) => countOf(db, goneReportTargets(now, null)),
    // Not a delete: the report stays open without the nick.
    deleteBatch: (db, now, limit) =>
      deleted(
        db,
        sql`update reports set target_nick = '' where id in (${goneReportTargets(now, limit)})`,
      ),
  },
  {
    name: 'oldModerationLog',
    count: (db, now) => countOf(db, oldModerationLog(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(db, sql`delete from moderation_log where id in (${oldModerationLog(now, limit)})`),
  },
  {
    name: 'oldSkinTrials',
    count: (db, now) => countOf(db, oldSkinTrials(now, null)),
    deleteBatch: async (db, now, limit) => {
      // Tokens are tiny and short-lived: all expired ones past the term go with each batch.
      await db.execute(
        sql`delete from skin_trial_tokens where expires_at < ${before(now, SKIN_TRIAL_KEEP_MS)}`,
      );
      return deleted(
        db,
        sql`delete from skin_trials where (user_id, item_id, day) in (${oldSkinTrials(now, limit)})`,
      );
    },
  },
  {
    name: 'oldAnalyticsEvents',
    count: (db, now) => countOf(db, oldAnalyticsEvents(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(
        db,
        sql`delete from analytics_events where id in (${oldAnalyticsEvents(now, limit)})`,
      ),
  },
  {
    // З825: a safety net for every way statistics can go off; the usual ways erase at once. Counts players, not rows.
    name: 'statisticsOff',
    count: (db, now) => countLeftBehind(db, now),
    deleteBatch: (db, now, limit) => clearLeftBehind(db, now, limit),
  },
  {
    name: 'oldInvites',
    count: (db, now) => countOf(db, oldInvites(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(db, sql`delete from invites where id in (${oldInvites(now, limit)})`),
  },
  {
    name: 'oldPushLog',
    count: (db, now) => countOf(db, oldPushLog(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(db, sql`delete from push_log where id in (${oldPushLog(now, limit)})`),
  },
  {
    // Not a row delete: the hash column is emptied.
    name: 'oldDeviceHashes',
    count: (db, now) => countOf(db, oldDeviceHashes(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(
        db,
        sql`update match_seats set device_hash = null
          where (match_id, seat) in (${oldDeviceHashes(now, limit)})`,
      ),
  },
  // Not row deletes either: columns are emptied. `updated_at` stays, since inactive guests are counted by it.
  {
    name: 'sessionDevices',
    count: (db, now) => countOf(db, sessionDevices(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(
        db,
        sql`update sessions set ip_address = null, user_agent = null
          where id in (${sessionDevices(now, limit)})`,
      ),
  },
  {
    name: 'pushUserAgents',
    count: (db) => countOf(db, pushUserAgents(null)),
    deleteBatch: (db, _now, limit) =>
      deleted(
        db,
        sql`update push_subscriptions set user_agent = null where id in (${pushUserAgents(limit)})`,
      ),
  },
  {
    name: 'googleTokens',
    count: (db) => countOf(db, googleTokens(null)),
    deleteBatch: (db, _now, limit) =>
      deleted(
        db,
        sql`update accounts set access_token = null, refresh_token = null, id_token = null,
            access_token_expires_at = null, refresh_token_expires_at = null
          where id in (${googleTokens(limit)})`,
      ),
  },
  {
    name: 'pastMinorUntil',
    count: (db, now) => countOf(db, pastMinorUntil(now, null)),
    // The condition again outside: a row whose month another request has just moved ahead is rechecked, and stays.
    deleteBatch: (db, now, limit) =>
      deleted(
        db,
        sql`update users set minor_until = null
          where id in (${pastMinorUntil(now, limit)}) and ${minorPast(now)}`,
      ),
  },
  {
    name: 'oldDeletedUsers',
    count: (db, now) => countOf(db, oldDeletedUsers(now, null)),
    deleteBatch: (db, now, limit) =>
      deleted(db, sql`delete from deleted_users where id in (${oldDeletedUsers(now, limit)})`),
  },
];
