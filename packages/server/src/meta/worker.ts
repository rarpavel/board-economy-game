/**
 * The meta step after a finished match (#111 decisions 1, 8): one worker per server process claims pending
 * `meta_jobs` (`FOR UPDATE SKIP LOCKED`), replays the journal into facts, computes XP for every human seat and
 * writes `match_results` and `user_progress` in the job's transaction. Rerunning a job writes nothing twice: a seat
 * already in `match_results` adds no XP again. Retries back off; after 5 failures the job is `failed` and logged
 * (the #74 alert hooks the log).
 *
 * Inputs not built yet read as their safe default: friendships (#110) → no friend bonus; time zones (#109) → UTC;
 * «Перша гра» (#95) → off; device hashes come from the room's start (#111 part 3, cleared here once used);
 * seats that left the room are not persisted yet, so a leaver counts by their own-turn share. The match clock and
 * limit come from the final snapshot (`room.clockMs`, `state.settings`) instead of new `matches` columns
 * (decision 1): the job runs right after the finish, long before #122 deletes snapshots.
 */
import { and, asc, eq, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import type { MatchState } from '@rollisle/engine';
import type { Db } from '../db/client.ts';
import { toJournalEntry } from '../db/journal-entry.ts';
import type { JournalEntry } from '../match.ts';
import {
  friendships,
  invites,
  journal,
  matchResults,
  matchSeats,
  matches,
  metaJobs,
  snapshots,
  userProgress,
  users,
  type MetaJobContext,
} from '../db/schema.ts';
import { achievementSteps } from './achievements.ts';
import { applyAchievementSteps } from './achievements-store.ts';
import { syncFieldAchievements } from './field-achievements.ts';
import { factSteps, type SeatFacts } from './facts.ts';
import { applyGoals } from './goals-store.ts';
import { leaguePoints } from './league.ts';
import { grantLevelRewards } from '../shop/rewards.ts';
import { levelOf } from './levels.ts';
import { dayKey } from './time.ts';
import { runInSlices } from '../slices.ts';
import { matchXp, type HumanContext } from './xp.ts';

export const META_MAX_ATTEMPTS = 5;
export const META_POLL_MS = 2_000;

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export interface LevelUp {
  readonly userId: string;
  readonly from: number;
  readonly to: number;
}

/** #112 hook: several levels in one match arrive as one call with the range. */
export type OnLevelUp = (up: LevelUp) => void;

/** #100: a human seat's result, once per seat (a rerun writes no new row and reports nothing). */
export interface SeatEnd {
  readonly userId: string;
  readonly matchId: string;
  readonly place: number;
  readonly players: number;
  readonly reason: 'clock' | 'last_standing' | 'no_humans';
  readonly emergencyTime: boolean;
  readonly realMin: number;
  readonly clockMin: number;
  readonly rounds: number;
  readonly xp: number;
  readonly leagueCounted: boolean;
  readonly ownMovesShareBp: number;
  readonly isFirstMatch: boolean;
  /** The seat's own play in this match (analytics `game_end`); absent where a caller has no facts. */
  readonly play?: SeatPlay;
}

/** What `game_end` tells about a seat's play, taken from its facts. */
export interface SeatPlay {
  readonly exit: 'finished' | 'bankrupt' | 'bankrupt_left' | 'surrender' | 'leave';
  readonly roundsPlayed: number;
  readonly propertiesBought: number;
  readonly levelsBuilt: number;
  readonly mortgages: number;
  readonly auctionsWon: number;
  readonly tradesCompleted: number;
}

export function seatPlay(f: SeatFacts): SeatPlay {
  return {
    exit: f.exit === 'bankruptLeft' ? 'bankrupt_left' : f.exit,
    roundsPlayed: f.roundsPlayed,
    propertiesBought: f.propertiesBought,
    levelsBuilt: f.levelsBuilt,
    mortgages: f.mortgages,
    auctionsWon: f.auctionsWon,
    tradesCompleted: f.tradesCompleted,
  };
}

export type OnSeatEnd = (end: SeatEnd) => void;

const END_REASON = { time: 'clock', lastStanding: 'last_standing', noHumans: 'no_humans' } as const;

interface JobResult {
  readonly ups: LevelUp[];
  readonly ends: SeatEnd[];
}

const backoffMs = (attempts: number): number => Math.min(60 * 60_000, 5_000 * 2 ** attempts);

/**
 * Bots-only matches of `userId` finished earlier on the UTC day of `at` (D75; time zones arrive with #109). Ordered
 * by finish time, not by processing order, so a retried job keeps its ordinal.
 */
async function botsOnlyBefore(tx: Tx, userId: string, matchId: string, at: Date): Promise<number> {
  const day = dayKey(at, null);
  const r = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n
    from match_results r join matches m on m.id = r.match_id
    where r.user_id = ${userId} and r.match_id <> ${matchId}
      and (m.finished_at < ${at} or (m.finished_at = ${at} and m.id < ${matchId}))
      and to_char(m.finished_at at time zone 'UTC', 'YYYY-MM-DD') = ${day}
      and (select count(*) from match_seats s where s.match_id = m.id and s.user_id is not null) = 1`);
  return r.rows[0]?.n ?? 0;
}

/**
 * Seats whose friend joined by their invite and played the match through (S03, W14): «Покликати друга» (the invite
 * names the seat) and a friend invite into the waiting room (`to_user`). `played` = the friend's seat counted for
 * progress (a person sat there, made ≥ 50% of its own turns and did not leave: a leaver's seat is played by a
 * substitute). A plain link or code join does not record whose invite it was. A dismissed friend invite is also
 * `used`; a friend who dismissed it and joined the room anyway still counts for the inviter.
 */
async function invitersOf(
  tx: Tx,
  matchId: string,
  seats: readonly { readonly seat: number; readonly userId: string | null }[],
  played: (seat: number) => boolean,
): Promise<number[]> {
  const used = await tx
    .select({ by: invites.createdBy, kind: invites.kind, seat: invites.seat, to: invites.toUser })
    .from(invites)
    .where(
      and(or(eq(invites.matchId, matchId), eq(invites.roomId, matchId)), isNotNull(invites.usedAt)),
    );
  const reached = (seat: number | undefined): boolean =>
    seat !== undefined && seats.some((s) => s.seat === seat && s.userId !== null) && played(seat);
  const out = new Set<number>();
  for (const u of used) {
    const inviter = seats.find((s) => s.userId === u.by)?.seat;
    const friend =
      u.kind === 'call_friend'
        ? (u.seat ?? undefined)
        : u.kind !== 'friend' || u.to === null
          ? undefined
          : seats.find((s) => s.userId === u.to)?.seat;
    if (inviter !== undefined && friend !== inviter && reached(friend)) out.add(inviter);
  }
  return [...out].sort((a, b) => a - b);
}

function* journalEntries(rows: readonly unknown[]): Generator<JournalEntry> {
  for (const row of rows) yield toJournalEntry(row);
}

/** Runs one job inside `tx`. Returns the level-ups it caused (already written) and the human seats' ends. */
async function runJob(tx: Tx, matchId: string, context: MetaJobContext): Promise<JobResult> {
  const [m] = await tx.select().from(matches).where(eq(matches.id, matchId));
  if (m?.status !== 'finished' || m.finishedAt === null) throw new Error('match is not finished');
  const rows = await tx
    .select({
      seq: journal.seq,
      actor: journal.actor,
      clientActionId: journal.clientActionId,
      action: journal.action,
    })
    .from(journal)
    .where(eq(journal.matchId, matchId))
    .orderBy(asc(journal.seq));
  const seatRows = await tx
    .select({
      seat: matchSeats.seat,
      userId: matchSeats.userId,
      turnsSubstituted: matchSeats.turnsSubstituted,
      joinedSeq: matchSeats.joinedSeq,
      leftSeq: matchSeats.leftSeq,
      deviceHash: matchSeats.deviceHash,
      isAnonymous: users.isAnonymous,
    })
    .from(matchSeats)
    .leftJoin(users, eq(users.id, matchSeats.userId))
    .where(eq(matchSeats.matchId, matchId));
  // #99: «Покликати друга» seats count their rounds from the moment the friend took them (M4).
  const joined = seatRows.flatMap((s) =>
    s.joinedSeq === null ? [] : [{ seat: s.seat as HumanContext['seat'], seq: s.joinedSeq }],
  );
  // D158, scenario audit r2 group 2 M-3: seats left with «Вийти» (0 XP, D176; the last place).
  const left = seatRows.flatMap((s) =>
    s.leftSeq === null ? [] : [{ seat: s.seat as HumanContext['seat'], seq: s.leftSeq }],
  );
  // #127: in slices, the rows parsed one by one as they are replayed: live matches share this process.
  const facts = await runInSlices(factSteps(journalEntries(rows), { left, joined }));
  const [snap] = await tx.select().from(snapshots).where(eq(snapshots.matchId, matchId));
  const state = snap?.state as MatchState | undefined;
  const roomSnap = snap?.room as
    { clockMs?: number; realMs?: number; emergencySeen?: boolean } | undefined;
  const clockMs = roomSnap?.clockMs ?? 0;
  const realMs =
    roomSnap?.realMs ?? (m.startedAt === null ? 0 : m.finishedAt.getTime() - m.startedAt.getTime());
  const settings = (m.settings ?? {}) as {
    learningPace?: boolean;
    /** #113 part 2: written by the room at the start. */
    rematch?: boolean;
    hostSeat?: number;
  };
  // #109: a user deleted since the match (no `users` row) gets no result link and no XP, like a bot seat.
  const seats = seatRows.map((s) => (s.isAnonymous === null ? { ...s, userId: null } : s));
  const humans = seats.filter((s) => s.userId !== null);
  const botsOnly = humans.length === 1;
  // З7: friendships of the humans that predate the start, for a home match (one network, different browsers).
  const humanIds = humans.map((h) => h.userId ?? '');
  const startedAt = m.startedAt ?? m.finishedAt;
  const priorFriends =
    humanIds.length < 2
      ? []
      : await tx
          .select({ lo: friendships.userLo, hi: friendships.userHi })
          .from(friendships)
          .where(
            and(
              inArray(friendships.userLo, humanIds),
              inArray(friendships.userHi, humanIds),
              lt(friendships.since, startedAt),
            ),
          );
  const friendSeatsOf = (userId: string): HumanContext['seat'][] =>
    humans.flatMap((o) =>
      o.userId !== null &&
      o.userId !== userId &&
      priorFriends.some(
        (p) => (p.lo === userId && p.hi === o.userId) || (p.hi === userId && p.lo === o.userId),
      )
        ? [o.seat as HumanContext['seat']]
        : [],
    );
  const ctx: HumanContext[] = [];
  for (const s of humans) {
    const userId = s.userId ?? '';
    const friendSeats = friendSeatsOf(userId);
    ctx.push({
      seat: s.seat as HumanContext['seat'],
      turnsSubstituted: s.turnsSubstituted,
      finishedBefore: context.finishedBefore[String(s.seat)] ?? 0,
      // M3: a mutual friend from before the start is in the match (+30 XP; retention audit M2).
      friendInMatch: friendSeats.length > 0,
      joinedBotSeat: s.joinedSeq !== null,
      botsOnlyOrdinalToday: botsOnly
        ? (await botsOnlyBefore(tx, userId, matchId, m.finishedAt)) + 1
        : null,
      linked: s.isAnonymous === false,
      deviceHash: s.deviceHash,
      friendSeats,
    });
  }
  const xp = matchXp(
    facts,
    {
      clockMs,
      limitMin: state?.settings.matchLimitMin ?? 40,
      firstGame: false,
      trainingTempo: settings.learningPace === true,
      callFriend: m.callFriend,
    },
    ctx,
  );

  // #113: the «люди» gate (D243) and the people context of the achievements.
  const people = humans.filter(
    (h) => (xp.find((x) => x.seat === h.seat)?.ownShareBp ?? 0) >= 5_000,
  );
  const peopleIds = people.map((h) => h.userId ?? '');
  const friendPairs =
    peopleIds.length < 2
      ? []
      : await tx
          .select({ lo: friendships.userLo, hi: friendships.userHi })
          .from(friendships)
          .where(
            and(inArray(friendships.userLo, peopleIds), inArray(friendships.userHi, peopleIds)),
          );
  // #113 part 2: the room's start settings (host, rematch) and the invites used into this match (inviters).
  const room = {
    hostSeat: typeof settings.hostSeat === 'number' ? settings.hostSeat : null,
    rematch: settings.rematch === true,
    inviters: await invitersOf(
      tx,
      matchId,
      seats,
      (seat) => xp.find((x) => x.seat === seat)?.countedProgress === true,
    ),
  };

  const ups: LevelUp[] = [];
  const ends: SeatEnd[] = [];
  for (const f of facts.seats) {
    const human = humans.find((h) => h.seat === f.seat);
    const r = xp.find((x) => x.seat === f.seat);
    const inserted = await tx
      .insert(matchResults)
      .values({
        matchId,
        seat: f.seat,
        userId: human?.userId ?? null,
        place: f.place,
        xp: r?.xp ?? 0,
        // З7: `home` caps the week's home matches (league.ts), `leagueSkip` explains the results line.
        xpBreakdown:
          r === undefined
            ? {}
            : {
                ...r.breakdown,
                ownShareBp: r.ownShareBp,
                ...(r.leagueHome ? { home: true } : {}),
                ...(r.leagueSkip === null ? {} : { leagueSkip: r.leagueSkip }),
              },
        countedWin: r?.countedWin ?? false,
        countedProgress: r?.countedProgress ?? false,
        leagueEligible: r?.leagueEligible ?? false,
        leaguePoints:
          r === undefined
            ? null
            : leaguePoints(f.place, facts.seats.length, r.leagueEligible, r.ownShareBp),
        finishedAt: m.finishedAt,
        facts: f,
      })
      .onConflictDoNothing()
      .returning({ seat: matchResults.seat });
    if (inserted.length > 0 && human?.userId != null && r !== undefined)
      ends.push({
        userId: human.userId,
        matchId,
        place: f.place,
        players: facts.seats.length,
        reason: END_REASON[facts.reason],
        emergencyTime: roomSnap?.emergencySeen === true,
        realMin: Math.floor(Math.max(0, realMs) / 60_000),
        clockMin: Math.floor(clockMs / 60_000),
        rounds: facts.rounds,
        xp: r.xp,
        leagueCounted: r.leagueEligible,
        ownMovesShareBp: r.ownShareBp,
        isFirstMatch: (context.finishedBefore[String(f.seat)] ?? 1) === 0,
        play: seatPlay(f),
      });
    // Written before (a rerun after a crash): its XP is already in user_progress.
    if (inserted.length === 0 || human?.userId == null || r === undefined || r.xp === 0) continue;
    const me = human.userId;
    const inPeople = peopleIds.includes(me) && people.length >= 2;
    const myFriends = friendPairs.flatMap((p) =>
      p.lo === me ? [p.hi] : p.hi === me ? [p.lo] : [],
    );
    // #114: weekly goals from counted matches (M7); a completed goal adds 60 XP with this match's XP.
    const goals = r.countedProgress
      ? await applyGoals(
          tx,
          me,
          {
            facts: f,
            players: facts.seats.length,
            people: inPeople,
            friendInMatch: myFriends.length > 0,
            rematch: room.rematch === true,
            invitedFriendFinished: (room.inviters ?? []).includes(f.seat),
          },
          m.finishedAt,
        )
      : { xp: 0 };
    // The row exists before it is locked: two jobs of a new user on two machines must not both start from 0.
    await tx.insert(userProgress).values({ userId: human.userId }).onConflictDoNothing();
    const [prev] = await tx
      .select()
      .from(userProgress)
      .where(eq(userProgress.userId, human.userId))
      .for('update');
    const total = (prev?.xpTotal ?? 0) + r.xp + goals.xp;
    const next = levelOf(total);
    await tx
      .update(userProgress)
      .set({ xpTotal: total, level: next.level, stars: next.stars, updatedAt: sql`now()` })
      .where(eq(userProgress.userId, human.userId));
    const from = prev?.level ?? 1;
    if (next.level > from) {
      // #112: the rewards land with the level, in the same transaction.
      await grantLevelRewards(tx, human.userId, next.level);
      ups.push({ userId: human.userId, from, to: next.level });
    }
    // #113: achievements from counted matches only (M7, D175), once per match like the XP above.
    let unlocked: string[] = [];
    let fields: string[] = [];
    if (r.countedProgress) {
      unlocked = await applyAchievementSteps(
        tx,
        me,
        achievementSteps({
          facts: f,
          countedWin: r.countedWin,
          people: inPeople,
          humans: people.length,
          friends: myFriends,
          newcomerOther: people.some(
            (h) => h.userId !== me && (context.finishedBefore[String(h.seat)] ?? 1) === 0,
          ),
          host: room.hostSeat === f.seat,
          rematch: room.rematch === true,
          invitedFriendFinished: (room.inviters ?? []).includes(f.seat),
        }),
        m.finishedAt,
      );
      fields = await syncFieldAchievements(tx, me, m.finishedAt, matchId);
    }
    // Scenario audit g6 G3-H1: what the match gave, for the results screen (the room reads it with the league).
    const gained = r.xp + goals.xp;
    const rewards = {
      gained,
      ...(next.level > from ? { levelTo: next.level } : {}),
      ...(unlocked.length > 0 ? { unlocked } : {}),
      // З910: apart from `unlocked`, which a server or client from before the field achievements reads too.
      ...(fields.length > 0 ? { fields } : {}),
    };
    await tx
      .update(matchResults)
      .set({ xpBreakdown: sql`${matchResults.xpBreakdown} || ${JSON.stringify(rewards)}::jsonb` })
      .where(and(eq(matchResults.matchId, matchId), eq(matchResults.seat, f.seat)));
  }
  // #111 decision 5: the device hashes served the league flag; nothing reads them again.
  await tx
    .update(matchSeats)
    .set({ deviceHash: null })
    .where(and(eq(matchSeats.matchId, matchId), isNotNull(matchSeats.deviceHash)));
  return { ups, ends };
}

/**
 * Claims and runs at most one due job. Returns the match id it handled, or null when nothing was due. A failure is
 * recorded on the job (attempts, error, backoff) and never thrown.
 */
export async function runNextMetaJob(
  db: Db,
  now: Date = new Date(),
  onLevelUp: OnLevelUp = () => undefined,
  onSeatEnd: OnSeatEnd = () => undefined,
): Promise<string | null> {
  // Set inside the transaction callback; a box keeps TypeScript from narrowing it to null.
  const box: { claimed: { readonly matchId: string; readonly attempts: number } | null } = {
    claimed: null,
  };
  let result: JobResult | null;
  try {
    result = await db.transaction(async (tx) => {
      const [job] = await tx
        .select()
        .from(metaJobs)
        .where(and(eq(metaJobs.status, 'pending'), sql`${metaJobs.runAfter} <= ${now}`))
        .orderBy(asc(metaJobs.runAfter))
        .limit(1)
        .for('update', { skipLocked: true });
      if (job === undefined) return null;
      box.claimed = { matchId: job.matchId, attempts: job.attempts };
      const done = await runJob(tx, job.matchId, job.context);
      await tx
        .update(metaJobs)
        .set({ status: 'done', attempts: job.attempts + 1, lastError: null })
        .where(eq(metaJobs.matchId, job.matchId));
      return done;
    });
  } catch (e) {
    const job = box.claimed;
    if (job === null) throw e;
    const attempts = job.attempts + 1;
    const failed = attempts >= META_MAX_ATTEMPTS;
    const message = (e as Error).message.slice(0, 500);
    try {
      await db
        .update(metaJobs)
        .set({
          attempts,
          lastError: message,
          status: failed ? 'failed' : 'pending',
          runAfter: new Date(now.getTime() + backoffMs(attempts)),
        })
        .where(eq(metaJobs.matchId, job.matchId));
    } catch (e2) {
      // The database is likely down: stop draining; the next poll tries again.
      console.error(`meta job ${job.matchId}: recording the failure failed`, (e2 as Error).message);
      return null;
    }
    if (failed) console.error(`meta job ${job.matchId} failed ${attempts} times: ${message}`);
    return job.matchId;
  }
  if (result === null) return null;
  // Committed: a failing hook must not send the job back to pending.
  for (const up of result.ups) {
    try {
      onLevelUp(up);
    } catch (e) {
      console.error('onLevelUp failed', (e as Error).message);
    }
  }
  for (const end of result.ends) {
    try {
      onSeatEnd(end);
    } catch (e) {
      console.error('onSeatEnd failed', (e as Error).message);
    }
  }
  return box.claimed?.matchId ?? null;
}

/** Polls for due jobs every META_POLL_MS and drains them; returns a stop function. */
export function startMetaWorker(db: Db, onLevelUp?: OnLevelUp, onSeatEnd?: OnSeatEnd): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void (async () => {
      try {
        while ((await runNextMetaJob(db, new Date(), onLevelUp, onSeatEnd)) !== null) {
          // drain
        }
      } catch (e) {
        console.error('meta worker', (e as Error).message);
      } finally {
        running = false;
      }
    })();
  }, META_POLL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
