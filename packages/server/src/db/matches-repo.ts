/**
 * The only module that talks SQL about matches (spec #62; used by #63 persistence and #64 recovery). Every write
 * that moves a match forward is guarded by the optimistic lock of D81: `last_seq` must be where the writer thinks
 * it is and `owner_machine` must still be this machine.
 */
import { isDeepStrictEqual } from 'node:util';
import { and, asc, eq, gt, inArray, isNull, lt, ne, notInArray, or, sql } from 'drizzle-orm';
import type { MatchState } from '@rollisle/engine';
import type { JournalEntry } from '../match.ts';
import { type Db, executeNamed } from './client.ts';
import type { RouteRow } from '../deploy/routing.ts';
import { assertIntegerJson, toJournalEntry } from './journal-entry.ts';
import { BOT_LEVELS, nextLadder } from '@rollisle/bots';
import { ladderOutcome } from '../bot-ladder.ts';
import {
  journal,
  matchSeats,
  matches,
  metaJobs,
  snapshots,
  users,
  type MatchStatus,
  type MetaJobContext,
} from './schema.ts';

export interface NewMatch {
  readonly id: string;
  readonly code: string | null;
  readonly seats: number;
  readonly settings: unknown;
  readonly ownerMachine: string;
  readonly leaseUntil: Date;
  readonly engineVersion: string;
  /** BOTS_CONFIG_VERSION (#98); omitted = not recorded. */
  readonly botsVersion?: string;
  readonly serverBuild: string;
  readonly protocolVersion: number;
  /** D438: a rematch's alias scope (the match it follows); omitted = this match's own id. */
  readonly aliasScope?: string | null;
}

export interface SeatRow {
  readonly seat: number;
  readonly userId: string | null;
  readonly tokenHash: string | null;
  readonly botLevel: string | null;
  /** #111 decision 5: the seat's device hash at the start (device.ts); null = unknown or a bot. */
  readonly deviceHash?: string | null;
  /** #99: when a «Покликати друга» friend took the seat from the bot; read for the restore, unset at the start. */
  readonly joinedSeq?: number | null;
}

export interface Snapshot {
  readonly seq: number;
  readonly state: MatchState;
  /** RoomSnapshot (#63); the room validates and upgrades it on load. */
  readonly room: unknown;
}

export interface MatchRow {
  readonly id: string;
  readonly code: string | null;
  readonly status: MatchStatus;
  readonly ownerMachine: string;
  readonly leaseUntil: Date;
  readonly lastSeq: number;
  readonly engineVersion: string;
  readonly serverBuild: string;
  readonly protocolVersion: number;
  readonly seats: number;
  readonly settings: unknown;
  readonly startedAt: Date | null;
  /** D438: null or absent = the match's own id scopes a 13–17 player's alias. */
  readonly aliasScope?: string | null;
}

export interface Recovery {
  readonly match: MatchRow;
  readonly seats: readonly SeatRow[];
  readonly journal: readonly JournalEntry[];
  readonly snapshot: Snapshot | null;
}

export type AppendResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'conflict' };

/** Statuses of a match that a machine is running and that must survive a restart. */
const LIVE: MatchStatus[] = ['playing', 'paused'];

/** Routing row of a new room (#62 decision 4): lobby members are not stored. */
export async function createMatch(db: Db, m: NewMatch): Promise<void> {
  assertIntegerJson(m.settings);
  await db.insert(matches).values({
    id: m.id,
    code: m.code,
    status: 'waiting',
    ownerMachine: m.ownerMachine,
    leaseUntil: m.leaseUntil,
    engineVersion: m.engineVersion,
    botsVersion: m.botsVersion ?? null,
    serverBuild: m.serverBuild,
    protocolVersion: m.protocolVersion,
    seats: m.seats,
    settings: m.settings,
    aliasScope: m.aliasScope ?? null,
  });
}

/**
 * The room started: status `playing` and the seats, written once before the first journal row. Safe to repeat
 * after a lost answer (still at seq 0): the seats are not written twice.
 */
export async function startMatch(
  db: Db,
  matchId: string,
  seats: readonly SeatRow[],
  now: Date,
  settings?: unknown,
): Promise<void> {
  await db.transaction(async (tx) => {
    const r = await tx
      .update(matches)
      .set({
        status: 'playing',
        startedAt: sql`coalesce(${matches.startedAt}, ${now})`,
        // Scenario audit r2 group 1 M-4: the host may have changed the waiting room's seats since it was created.
        ...(seats.length > 0 ? { seats: seats.length } : {}),
        ...(settings === undefined ? {} : { settings }),
      })
      .where(
        and(
          eq(matches.id, matchId),
          or(
            eq(matches.status, 'waiting'),
            and(eq(matches.status, 'playing'), eq(matches.lastSeq, 0)),
          ),
        ),
      )
      .returning({ id: matches.id });
    if (r.length !== 1) throw new Error(`match ${matchId} is not waiting`);
    if (seats.length > 0) {
      await tx
        .insert(matchSeats)
        .values(seats.map((s) => ({ matchId, ...s })))
        .onConflictDoNothing();
    }
  });
}

/**
 * A waiting row of this machine that still holds `code` but is not one of `live` (rooms of this process whose start
 * is not written yet) is left over from before a restart (waiting rooms are not recovered, #62 decision 4): it is
 * abandoned so the code can be used again.
 */
export async function abandonStaleWaiting(
  db: Db,
  machineId: string,
  code: string,
  live: readonly string[],
  now: Date,
): Promise<void> {
  await db
    .update(matches)
    .set({ status: 'abandoned', finishedAt: now })
    .where(
      and(
        eq(matches.code, code),
        eq(matches.status, 'waiting'),
        eq(matches.ownerMachine, machineId),
        live.length > 0 ? notInArray(matches.id, [...live]) : undefined,
      ),
    );
}

/** A waiting room that closed without a start (expired, everyone left). */
export async function abandonWaiting(
  db: Db,
  matchId: string,
  machineId: string,
  now: Date,
): Promise<void> {
  await db
    .update(matches)
    .set({ status: 'abandoned', finishedAt: now })
    .where(
      and(
        eq(matches.id, matchId),
        eq(matches.ownerMachine, machineId),
        eq(matches.status, 'waiting'),
      ),
    );
}

/** JSON of a match's config, by identity: the engine never changes it and every state of the match shares it. */
const configJson = new WeakMap<object, string>();

/** The state as JSON text, integers checked (D1). The config is half of it and is written out once per match. */
function stateJson(state: MatchState): string {
  const { config, ...rest } = state;
  let c = configJson.get(config);
  if (c === undefined) {
    assertIntegerJson(config);
    c = JSON.stringify(config);
    configJson.set(config, c);
  }
  assertIntegerJson(rest);
  return `{"config":${c},${JSON.stringify(rest).slice(1)}`;
}

/**
 * Appends consecutive journal entries and upserts the snapshot taken after the last of them, atomically (#63): one
 * statement, so one round trip and one copy of the state per write (this runs after every action of every match,
 * #127). `expectedSeq` is `last_seq` before the write; zero updated rows = another machine owns or moved the match,
 * and then nothing is written.
 */
export async function appendActions(
  db: Db,
  matchId: string,
  machineId: string,
  expectedSeq: number,
  entries: readonly JournalEntry[],
  snapshot: Snapshot,
): Promise<AppendResult> {
  const last = entries[entries.length - 1];
  if (last === undefined) throw new Error('appendActions: no entries');
  entries.forEach((e, i) => {
    if (e.seq !== expectedSeq + 1 + i) throw new Error(`appendActions: seq ${e.seq} out of order`);
    assertIntegerJson(e.action);
  });
  if (snapshot.seq !== last.seq)
    throw new Error('appendActions: snapshot is not at the last entry');
  assertIntegerJson(snapshot.room);
  const state = stateJson(snapshot.state);
  const room = JSON.stringify(snapshot.room);
  const rows = JSON.stringify(
    entries.map((e) => ({
      seq: e.seq,
      actor: e.actor === 'system' ? null : e.actor,
      client_action_id: e.clientActionId ?? null,
      action: e.action,
    })),
  );
  // Named: parsing and planning it anew was a quarter of what a move cost the database.
  const r = await executeNamed(
    db,
    'append_actions',
    sql`
    with moved as (
      update ${matches} set last_seq = ${last.seq}
      where ${and(
        eq(matches.id, matchId),
        eq(matches.lastSeq, expectedSeq),
        eq(matches.ownerMachine, machineId),
        inArray(matches.status, LIVE),
      )}
      returning ${matches.id} as id
    ), written as (
      insert into ${journal} (match_id, seq, actor, client_action_id, action)
      select moved.id, e.seq, e.actor, e.client_action_id, e.action
      from moved, jsonb_to_recordset(${rows}::jsonb)
        as e(seq integer, actor smallint, client_action_id uuid, action jsonb)
    )
    insert into ${snapshots} (match_id, seq, state, room)
    select moved.id, ${snapshot.seq}, ${state}::jsonb, ${room}::jsonb
    from moved
    on conflict (match_id) do update
      set seq = excluded.seq, state = excluded.state, room = excluded.room, written_at = now()
    returning match_id`,
  );
  return r.rows.length === 1 ? { ok: true } : { ok: false, reason: 'conflict' };
}

/**
 * After a write whose answer was lost (a client-side timeout, a dropped connection) the statement may still have
 * landed. Returns the last seq of `entries` that is stored, `expectedSeq` when none is, or null when the match moved
 * some other way: another owner, not live, or a stored row that is not ours.
 */
export async function writtenUpTo(
  db: Db,
  matchId: string,
  machineId: string,
  expectedSeq: number,
  entries: readonly JournalEntry[],
): Promise<number | null> {
  const [m] = await db
    .select({ lastSeq: matches.lastSeq })
    .from(matches)
    .where(
      and(
        eq(matches.id, matchId),
        eq(matches.ownerMachine, machineId),
        inArray(matches.status, LIVE),
      ),
    );
  if (m === undefined || m.lastSeq < expectedSeq || m.lastSeq > expectedSeq + entries.length)
    return null;
  const rows = await db
    .select({
      seq: journal.seq,
      actor: journal.actor,
      clientActionId: journal.clientActionId,
      action: journal.action,
    })
    .from(journal)
    .where(and(eq(journal.matchId, matchId), gt(journal.seq, expectedSeq)))
    .orderBy(asc(journal.seq));
  const ours: unknown = JSON.parse(JSON.stringify(entries.slice(0, m.lastSeq - expectedSeq)));
  return isDeepStrictEqual(rows.map(toJournalEntry), ours) ? m.lastSeq : null;
}

/** Everything #64 needs to rebuild a match: its row, seats, the whole journal in seq order and the snapshot. */
export async function loadForRecovery(db: Db, matchId: string): Promise<Recovery | null> {
  const [m] = await db.select().from(matches).where(eq(matches.id, matchId));
  if (m === undefined) return null;
  const seats = await db
    .select({
      seat: matchSeats.seat,
      userId: matchSeats.userId,
      tokenHash: matchSeats.tokenHash,
      botLevel: matchSeats.botLevel,
      joinedSeq: matchSeats.joinedSeq,
    })
    .from(matchSeats)
    .where(eq(matchSeats.matchId, matchId))
    .orderBy(asc(matchSeats.seat));
  const rows = await db
    .select({
      seq: journal.seq,
      actor: journal.actor,
      clientActionId: journal.clientActionId,
      action: journal.action,
    })
    .from(journal)
    .where(eq(journal.matchId, matchId))
    .orderBy(asc(journal.seq));
  const [snap] = await db.select().from(snapshots).where(eq(snapshots.matchId, matchId));
  return {
    match: {
      id: m.id,
      code: m.code,
      status: m.status,
      ownerMachine: m.ownerMachine,
      leaseUntil: m.leaseUntil,
      lastSeq: m.lastSeq,
      engineVersion: m.engineVersion,
      serverBuild: m.serverBuild,
      protocolVersion: m.protocolVersion,
      seats: m.seats,
      settings: m.settings,
      startedAt: m.startedAt,
      aliasScope: m.aliasScope,
    },
    seats,
    journal: rows.map(toJournalEntry),
    snapshot:
      snap === undefined
        ? null
        : { seq: snap.seq, state: snap.state as MatchState, room: snap.room },
  };
}

/** Live matches this machine owns, or whose owner let the lease run out (D81). */
export async function listRecoverable(
  db: Db,
  machineId: string,
  now: Date,
): Promise<{ id: string; ownerMachine: string }[]> {
  return db
    .select({ id: matches.id, ownerMachine: matches.ownerMachine })
    .from(matches)
    .where(
      and(
        inArray(matches.status, LIVE),
        or(eq(matches.ownerMachine, machineId), lt(matches.leaseUntil, now)),
      ),
    )
    .orderBy(asc(matches.createdAt));
}

/**
 * Takes a live match over (#64): this machine already owns it, or its owner let the lease run out (D81). Returns
 * `last_seq` on success, null when another machine still holds a valid lease.
 */
export async function claimMatch(
  db: Db,
  matchId: string,
  machineId: string,
  now: Date,
  leaseUntil: Date,
): Promise<number | null> {
  const r = await db
    .update(matches)
    .set({ ownerMachine: machineId, leaseUntil })
    .where(
      and(
        eq(matches.id, matchId),
        inArray(matches.status, LIVE),
        or(eq(matches.ownerMachine, machineId), lt(matches.leaseUntil, now)),
      ),
    )
    .returning({ lastSeq: matches.lastSeq });
  return r[0]?.lastSeq ?? null;
}

/** Network audit r3 M4: the rules version of a live match and who held it last, before a claim (null = not live). */
export async function ownerOfVersion(
  db: Db,
  matchId: string,
): Promise<{ engineVersion: string; ownerMachine: string; leaseUntil: Date } | null> {
  const [r] = await db
    .select({
      engineVersion: matches.engineVersion,
      ownerMachine: matches.ownerMachine,
      leaseUntil: matches.leaseUntil,
    })
    .from(matches)
    .where(and(eq(matches.id, matchId), inArray(matches.status, LIVE)));
  return r ?? null;
}

/** Routing row (#72): who owns a match, by id. */
export async function routeById(db: Db, matchId: string): Promise<RouteRow | null> {
  const [r] = await db
    .select({
      ownerMachine: matches.ownerMachine,
      leaseUntil: matches.leaseUntil,
      status: matches.status,
    })
    .from(matches)
    .where(eq(matches.id, matchId));
  return r === undefined ? null : { ...r, leaseUntil: r.leaseUntil.getTime() };
}

/** Backlog C15, D08 (spec §25 З459): the routing row of a match and whether it ever started. */
export async function endRowById(
  db: Db,
  matchId: string,
): Promise<(RouteRow & { readonly started: boolean }) | null> {
  const [r] = await db
    .select({
      ownerMachine: matches.ownerMachine,
      leaseUntil: matches.leaseUntil,
      status: matches.status,
      startedAt: matches.startedAt,
    })
    .from(matches)
    .where(eq(matches.id, matchId));
  return r === undefined
    ? null
    : {
        ownerMachine: r.ownerMachine,
        leaseUntil: r.leaseUntil.getTime(),
        status: r.status,
        started: r.startedAt !== null,
      };
}

/** Routing row (#72): who holds the waiting room with this code (D86 codes are unique among waiting rooms). */
export async function routeByCode(db: Db, code: string): Promise<RouteRow | null> {
  const [r] = await db
    .select({
      ownerMachine: matches.ownerMachine,
      leaseUntil: matches.leaseUntil,
      status: matches.status,
    })
    .from(matches)
    .where(and(eq(matches.code, code), eq(matches.status, 'waiting')));
  return r === undefined ? null : { ...r, leaseUntil: r.leaseUntil.getTime() };
}

/**
 * Network audit r3 M2: a match in play on another live machine started from a waiting room with this code (a deploy
 * drains the old slot while the new one takes code joins).
 */
export async function codeStartedElsewhere(
  db: Db,
  code: string,
  self: string,
  now: Date,
): Promise<boolean> {
  const [r] = await db
    .select({ id: matches.id })
    .from(matches)
    .where(
      and(
        eq(matches.code, code),
        inArray(matches.status, ['playing', 'paused']),
        ne(matches.ownerMachine, self),
        gt(matches.leaseUntil, now),
      ),
    )
    .limit(1);
  return r !== undefined;
}

/**
 * Network audit r2 N1: the other live machines that hold a match in play with a seat of `userId` (a deploy drains the
 * old slot while the new one answers the hub). Only machines whose lease is live; this machine is left out.
 */
export async function ownersOfUserMatches(
  db: Db,
  userId: string,
  self: string,
  now: Date,
): Promise<string[]> {
  const rows = await db
    .selectDistinct({ ownerMachine: matches.ownerMachine })
    .from(matches)
    .innerJoin(matchSeats, eq(matchSeats.matchId, matches.id))
    .where(
      and(
        inArray(matches.status, ['playing', 'paused']),
        ne(matches.ownerMachine, self),
        gt(matches.leaseUntil, now),
        eq(matchSeats.userId, userId),
      ),
    );
  return rows.map((r) => r.ownerMachine);
}

/**
 * Scenario audit r7 group 3 (spec §25 З407): live matches with a seat of `userId` that nobody holds: the owner let the
 * lease run out (an urgent rollout took the old slot down after the new one had booted), so no machine answers for
 * them until one claims them; also this machine's own (a claim in flight). `left_seq` is written only when the match
 * ends, so during play a seat left with «Вийти» is found too; the restored room reads «Вийти» from its snapshot (З425)
 * and does not name the match to that seat. Oldest first.
 */
export async function orphanMatchesOfUser(
  db: Db,
  userId: string,
  self: string,
  now: Date,
): Promise<string[]> {
  const rows = await db
    .selectDistinct({ id: matches.id, createdAt: matches.createdAt })
    .from(matches)
    .innerJoin(matchSeats, eq(matchSeats.matchId, matches.id))
    .where(
      and(
        inArray(matches.status, LIVE),
        // This machine's own too: a claim of another request may have just taken it (its room is still being built).
        or(lt(matches.leaseUntil, now), eq(matches.ownerMachine, self)),
        eq(matchSeats.userId, userId),
        isNull(matchSeats.leftSeq),
      ),
    )
    .orderBy(asc(matches.createdAt));
  return rows.map((r) => r.id);
}

/**
 * Backlog D09 (spec §25 З457): whether the user still holds a seat in a live match another machine owns. The hub asks
 * again for it a while (its slot may be down and come back, or its lease run out so this machine claims it).
 * `left_seq` is written only at the finish, so one who left with «Вийти» still reads as held until then; the client
 * caps its asking (ReturnBanner PENDING_MS).
 */
export async function heldElsewhere(db: Db, userId: string, self: string): Promise<boolean> {
  const rows = await db
    .select({ id: matches.id })
    .from(matches)
    .innerJoin(matchSeats, eq(matchSeats.matchId, matches.id))
    .where(
      and(
        inArray(matches.status, LIVE),
        ne(matches.ownerMachine, self),
        eq(matchSeats.userId, userId),
        isNull(matchSeats.leftSeq),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Network audit r3 M1: the other live machines with a waiting room. A waiting room keeps no seats in the database
 * (they are written at the start), so such a machine is asked about the user and answers from its own rooms.
 */
export async function ownersOfWaitingRooms(db: Db, self: string, now: Date): Promise<string[]> {
  const rows = await db
    .selectDistinct({ ownerMachine: matches.ownerMachine })
    .from(matches)
    .where(
      and(
        eq(matches.status, 'waiting'),
        ne(matches.ownerMachine, self),
        gt(matches.leaseUntil, now),
      ),
    );
  return rows.map((r) => r.ownerMachine);
}

/** Extends the lease of every waiting or live match this machine owns; returns how many. */
export async function renewLeases(db: Db, machineId: string, leaseUntil: Date): Promise<number> {
  const r = await db
    .update(matches)
    .set({ leaseUntil })
    .where(and(eq(matches.ownerMachine, machineId), inArray(matches.status, ['waiting', ...LIVE])))
    .returning({ id: matches.id });
  return r.length;
}

/** A fresh snapshot without a new journal row (shutdown, #64): only at the stored `last_seq`, only by the owner. */
export async function writeSnapshot(
  db: Db,
  matchId: string,
  machineId: string,
  snapshot: Snapshot,
): Promise<boolean> {
  assertIntegerJson(snapshot.state);
  assertIntegerJson(snapshot.room);
  return db.transaction(async (tx) => {
    const owned = await tx
      .select({ id: matches.id })
      .from(matches)
      .where(
        and(
          eq(matches.id, matchId),
          eq(matches.ownerMachine, machineId),
          eq(matches.lastSeq, snapshot.seq),
        ),
      )
      .for('update');
    if (owned.length !== 1) return false;
    await tx
      .insert(snapshots)
      .values({ matchId, seq: snapshot.seq, state: snapshot.state, room: snapshot.room })
      .onConflictDoUpdate({
        target: snapshots.matchId,
        set: {
          seq: snapshot.seq,
          state: snapshot.state,
          room: snapshot.room,
          writtenAt: sql`now()`,
        },
      });
    return true;
  });
}

/** Shutdown (#64): this machine's live matches may be claimed at once by the next machine. */
export async function releaseLeases(db: Db, machineId: string, now: Date): Promise<number> {
  const r = await db
    .update(matches)
    .set({ leaseUntil: now })
    .where(and(eq(matches.ownerMachine, machineId), inArray(matches.status, LIVE)))
    .returning({ id: matches.id });
  return r.length;
}

/**
 * Network audit r5 M1 review: on exit this machine's finished matches stop being routed here (their results rooms
 * close with it): `routedUntil` is the lease past which the routing no longer trusts the owner of a finished match.
 */
export async function releaseFinished(
  db: Db,
  machineId: string,
  routedUntil: Date,
): Promise<number> {
  const r = await db
    .update(matches)
    .set({ leaseUntil: routedUntil })
    .where(
      and(
        eq(matches.ownerMachine, machineId),
        eq(matches.status, 'finished'),
        gt(matches.leaseUntil, routedUntil),
      ),
    )
    .returning({ id: matches.id });
  return r.length;
}

/** Live status change (playing ⇄ paused) by the owner. */
export async function setLiveStatus(
  db: Db,
  matchId: string,
  machineId: string,
  status: 'playing' | 'paused',
): Promise<boolean> {
  const r = await db
    .update(matches)
    .set({ status })
    .where(
      and(
        eq(matches.id, matchId),
        eq(matches.ownerMachine, machineId),
        inArray(matches.status, LIVE),
      ),
    )
    .returning({ id: matches.id });
  return r.length === 1;
}

/**
 * #97: moves the bot ladder of the human of a solo match with bots, inside the transaction that finishes the match
 * (the status guard above makes it happen once). The last snapshot is the final state: the writer finishes only
 * after every journal row is written.
 */
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function updateBotLadder(tx: Tx, matchId: string): Promise<void> {
  const seats = await tx
    .select({
      seat: matchSeats.seat,
      userId: matchSeats.userId,
      tokenHash: matchSeats.tokenHash,
      botLevel: matchSeats.botLevel,
    })
    .from(matchSeats)
    .where(eq(matchSeats.matchId, matchId));
  const snap = await tx
    .select({ state: snapshots.state })
    .from(snapshots)
    .where(eq(snapshots.matchId, matchId));
  const outcome = ladderOutcome(seats, (snap[0]?.state as MatchState | undefined) ?? null);
  if (outcome === null) return;
  const u = await tx
    .select({ level: users.botLevel, lossStreak: users.botLossStreak })
    .from(users)
    .where(eq(users.id, outcome.userId))
    .for('update');
  const row = u[0];
  if (row === undefined) return;
  const level = BOT_LEVELS.find((l) => l === row.level) ?? 'easy';
  const next = nextLadder({ level, lossStreak: row.lossStreak }, outcome.place, outcome.players);
  await tx
    .update(users)
    .set({ botLevel: next.level, botLossStreak: next.lossStreak })
    .where(eq(users.id, outcome.userId));
}

/**
 * #99 «Покликати друга»: the bot seat a friend took gets the user and token hash (the restore makes it a human seat),
 * loses its bot level and remembers `joined_seq`; the match is marked `call_friend`. Only while this machine owns the
 * live match. Safe to repeat.
 */
export async function takeBotSeat(
  db: Db,
  matchId: string,
  machineId: string,
  seat: { seat: number; userId: string | null; tokenHash: string; joinedSeq: number },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const r = await tx
      .update(matches)
      .set({ callFriend: true })
      .where(
        and(
          eq(matches.id, matchId),
          eq(matches.ownerMachine, machineId),
          inArray(matches.status, LIVE),
        ),
      )
      .returning({ id: matches.id });
    if (r.length !== 1) return false;
    await tx
      .update(matchSeats)
      .set({
        userId: seat.userId,
        tokenHash: seat.tokenHash,
        botLevel: null,
        joinedSeq: seat.joinedSeq,
      })
      .where(and(eq(matchSeats.matchId, matchId), eq(matchSeats.seat, seat.seat)));
    return true;
  });
}

/** End of a match (or of a waiting room nobody started): status, time and the per-seat turn counters. */
export async function finishMatch(
  db: Db,
  matchId: string,
  machineId: string,
  status: 'finished' | 'abandoned',
  now: Date,
  turns: readonly { seat: number; total: number; substituted: number; leftSeq?: number }[] = [],
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const r = await tx
      .update(matches)
      .set({ status, finishedAt: now })
      .where(
        and(
          eq(matches.id, matchId),
          eq(matches.ownerMachine, machineId),
          inArray(matches.status, ['waiting', ...LIVE]),
        ),
      )
      .returning({ id: matches.id });
    if (r.length !== 1) return false;
    if (status === 'finished') await updateBotLadder(tx, matchId);
    for (const t of turns) {
      await tx
        .update(matchSeats)
        .set({
          turnsTotal: t.total,
          turnsSubstituted: t.substituted,
          ...(t.leftSeq === undefined ? {} : { leftSeq: t.leftSeq }),
        })
        .where(and(eq(matchSeats.matchId, matchId), eq(matchSeats.seat, t.seat)));
    }
    if (status === 'finished') {
      // #111: the meta step runs after this transaction; it needs each player's count before the increment below.
      // Locked: two matches of one user finishing at once must not both see 0 (the first-match 150 XP).
      const before = await tx
        .select({ seat: matchSeats.seat, finished: users.finishedMatches })
        .from(matchSeats)
        .innerJoin(users, eq(users.id, matchSeats.userId))
        .where(eq(matchSeats.matchId, matchId))
        // D436: users rows are locked in id order everywhere (friends.ts sendRequest), so the two cannot deadlock.
        .orderBy(asc(users.id))
        .for('update', { of: users });
      const context: MetaJobContext = {
        finishedBefore: Object.fromEntries(before.map((b) => [String(b.seat), b.finished])),
      };
      await tx.insert(metaJobs).values({ matchId, context }).onConflictDoNothing();
      // D118, D132: a finished match makes its players no longer new (#69).
      await tx
        .update(users)
        .set({ finishedMatches: sql`${users.finishedMatches} + 1` })
        .where(
          inArray(
            users.id,
            tx
              .select({ id: sql<string>`${matchSeats.userId}` })
              .from(matchSeats)
              .where(eq(matchSeats.matchId, matchId)),
          ),
        );
    }
    return true;
  });
}
