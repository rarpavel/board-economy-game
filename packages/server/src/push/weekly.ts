/**
 * #120 decision 4c with #115 decision 5: the weekly league summary push. Every few minutes each process looks for
 * players who have a push subscription with the weekly switch on, a league match in the last two weeks and no
 * weekly push since their local Monday 00:00. For each, outside quiet hours (so from Monday 09:00 local), the
 * summary of the last finished week is read (`summaryOf`, which writes it on this first read); a player with a card
 * not yet seen gets the push. `sendPush` keeps the one-a-day limit: a day already used holds the summary until the
 * next 09:00, and two processes at once send one push (the prefs row is locked). Players of 13–17 never get it
 * (spec 121 decision 6): the league screen still shows them the card.
 */
import { and, eq, gte, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import { minorPolicy } from '../accounts/minor.ts';
import type { Db } from '../db/client.ts';
import { matchResults, pushLog, pushPrefs, pushSubscriptions, users } from '../db/schema.ts';
import { zoneOf } from '../meta/goals-store.ts';
import { summaryOf, weekWindow } from '../meta/league-store.ts';
import { reportError } from '../observability/sentry.ts';
import { isQuiet } from './policy.ts';
import { sendPush, type PushOutcome } from './push.ts';
import type { PushTransport } from './transport.ts';

export const WEEKLY_CHECK_MS = 10 * 60_000;
/** Where a tap on the weekly push goes: the league (#116 screens). */
export const WEEKLY_URL = '/league';
/** The last finished local week lies within this much before now (two weeks and a day for any zone). */
const LAST_WEEK_REACH_MS = 15 * 86_400_000;

/** One pass; returns the outcome per user it tried to push. */
export async function runWeeklyPush(
  db: Db,
  transport: PushTransport,
  now: Date,
): Promise<Map<string, PushOutcome>> {
  const since = new Date(now.getTime() - LAST_WEEK_REACH_MS);
  // Subscribed, weekly switch on (no prefs row = defaults on), and a league match recently. Few rows: the league
  // needs league-eligible matches (none before #111 part 3).
  const subscribed = await db
    .selectDistinct({ userId: pushSubscriptions.userId, minorUntil: users.minorUntil })
    .from(pushSubscriptions)
    .innerJoin(users, eq(users.id, pushSubscriptions.userId))
    .leftJoin(pushPrefs, eq(pushPrefs.userId, pushSubscriptions.userId))
    .where(or(isNull(pushPrefs.userId), eq(pushPrefs.weekly, true)));
  const ids = subscribed.filter((r) => minorPolicy(r, now).nudges).map((r) => r.userId);
  const out = new Map<string, PushOutcome>();
  if (ids.length === 0) return out;
  const played = await db
    .selectDistinct({ userId: matchResults.userId })
    .from(matchResults)
    .where(
      and(
        inArray(matchResults.userId, ids),
        isNotNull(matchResults.leaguePoints),
        gte(matchResults.finishedAt, since),
      ),
    );
  for (const { userId } of played) {
    if (userId === null) continue;
    try {
      const zone = await zoneOf(db, userId, now);
      // Nothing goes in quiet hours; on Monday that keeps the summary until 09:00 local.
      if (isQuiet(now, zone)) continue;
      const week = weekWindow(now, zone);
      const [sent] = await db
        .select({ id: pushLog.id })
        .from(pushLog)
        .where(
          and(
            eq(pushLog.userId, userId),
            eq(pushLog.kind, 'weekly'),
            gte(pushLog.sentAt, week.start),
          ),
        )
        .limit(1);
      if (sent !== undefined) continue;
      // Own league match in the last finished week: else no card, and the circle is not ranked on every pass.
      const last = weekWindow(new Date(week.start.getTime() - 86_400_000), zone);
      const [own] = await db
        .select({ seat: matchResults.seat })
        .from(matchResults)
        .where(
          and(
            eq(matchResults.userId, userId),
            isNotNull(matchResults.leaguePoints),
            gte(matchResults.finishedAt, last.start),
            lt(matchResults.finishedAt, last.end),
          ),
        )
        .limit(1);
      if (own === undefined) continue;
      // Seen in the app already, or a week without league points: no push.
      if ((await summaryOf(db, userId, now)) === null) continue;
      out.set(
        userId,
        await sendPush(db, transport, userId, { kind: 'weekly', nick: null, url: WEEKLY_URL }, now),
      );
    } catch (e) {
      reportError('weekly push', e);
    }
  }
  return out;
}

/** Runs `runWeeklyPush` every WEEKLY_CHECK_MS; returns a stop function. */
export function startWeeklyPush(db: Db, transport: PushTransport): () => void {
  let running = false;
  const tick = (): void => {
    if (running) return;
    running = true;
    runWeeklyPush(db, transport, new Date())
      .catch((e: unknown) => reportError('weekly push', e))
      .finally(() => {
        running = false;
      });
  };
  const timer = setInterval(tick, WEEKLY_CHECK_MS);
  timer.unref();
  return () => clearInterval(timer);
}
