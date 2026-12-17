/**
 * Match persistence (spec #62; spec v9 §16 «Стан партії», «Відновлення партії», D81, D82, D90, D93, D123; ADR 0006).
 * `matches` routes and owns a match, `journal` is the append-only action log, `snapshots` keeps only the latest
 * state per match (any earlier state is a replay of the journal), `match_seats` links seats to accounts. No user
 * ids, nicks or IPs go into `journal`, `snapshots` or `matches` (D90).
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export * from './auth-schema.ts';
import { users } from './auth-schema.ts';

export const MATCH_STATUSES = ['waiting', 'playing', 'paused', 'finished', 'abandoned'] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];
export const matchStatus = pgEnum('match_status', MATCH_STATUSES);

const at = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const matches = pgTable(
  'matches',
  {
    /** = Colyseus roomId (ADR 0006). */
    id: uuid('id').primaryKey(),
    /** 6-char room code (D86) while the room waits; kept afterwards for support. */
    code: text('code'),
    status: matchStatus('status').notNull(),
    ownerMachine: text('owner_machine').notNull(),
    leaseUntil: at('lease_until').notNull(),
    lastSeq: integer('last_seq').notNull().default(0),
    engineVersion: text('engine_version').notNull(),
    /** BOTS_CONFIG_VERSION of @rollisle/bots (#98), so a dispute replay knows the bots; null = before #98. */
    botsVersion: text('bots_version'),
    serverBuild: text('server_build').notNull(),
    protocolVersion: integer('protocol_version').notNull(),
    seats: smallint('seats').notNull(),
    /** Host settings as sent (validated by protocol). */
    settings: jsonb('settings').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    startedAt: at('started_at'),
    finishedAt: at('finished_at'),
  },
  (t) => [
    uniqueIndex('matches_waiting_code')
      .on(t.code)
      .where(sql`${t.status} = 'waiting'`),
    index('matches_status_owner').on(t.status, t.ownerMachine),
    index('matches_status_lease').on(t.status, t.leaseUntil),
  ],
);

export const matchSeats = pgTable(
  'match_seats',
  {
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    seat: smallint('seat').notNull(),
    /**
     * Better Auth user id (`users.id`, #69). No foreign key: the #62 tests store seats of made-up users. Whoever
     * deletes an account (#109) empties its seat links in the same transaction (D90); the guest cleanup keeps every
     * guest that has a seat.
     */
    userId: text('user_id'),
    /** sha256 of the seat token (ADR 0006); the token itself is never stored. */
    tokenHash: text('token_hash'),
    /** easy | intermediate | medium for a bot seat. */
    botLevel: text('bot_level'),
    turnsTotal: integer('turns_total').notNull().default(0),
    turnsSubstituted: integer('turns_substituted').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.seat] })],
);

export const journal = pgTable(
  'journal',
  {
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    /** Engine seat; null = system. */
    actor: smallint('actor'),
    clientActionId: uuid('client_action_id'),
    /** The merged action exactly as applied (ADR 0003 §4). */
    action: jsonb('action').notNull(),
    at: at('at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.seq] })],
);

export const snapshots = pgTable('snapshots', {
  matchId: uuid('match_id')
    .primaryKey()
    .references(() => matches.id, { onDelete: 'cascade' }),
  seq: integer('seq').notNull(),
  /** Full server-side MatchState (deck order included): never leaves the server, never logged. */
  state: jsonb('state').notNull(),
  /** RoomSnapshot (#63): room-side state the engine does not hold. */
  room: jsonb('room').notNull(),
  writtenAt: at('written_at').notNull().defaultNow(),
});

/**
 * Rate-limit counters shared by every server process (#70, D88): one fixed window per key. Keys hold an IP (or its
 * IPv6 /64) or a user id and never anything else; rows older than a day are pruned.
 */
export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  windowStart: at('window_start').notNull(),
});

export const META_JOB_STATUSES = ['pending', 'done', 'failed'] as const;

/** `meta_jobs.context`: `finishedBefore[seat]` = `users.finished_matches` of the seat's user before this match. */
export interface MetaJobContext {
  readonly finishedBefore: Readonly<Record<string, number>>;
}
export type MetaJobStatus = (typeof META_JOB_STATUSES)[number];

/**
 * One meta step per finished match (#111 decision 1): written in the transaction that finishes the match, run by
 * the meta worker. `context` holds what is only true at that moment (`finishedBefore` per seat, before the
 * `users.finished_matches` increment).
 */
export const metaJobs = pgTable(
  'meta_jobs',
  {
    matchId: uuid('match_id')
      .primaryKey()
      .references(() => matches.id, { onDelete: 'cascade' }),
    status: text('status').$type<MetaJobStatus>().notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    runAfter: at('run_after').notNull().defaultNow(),
    lastError: text('last_error'),
    context: jsonb('context').$type<MetaJobContext>().notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('meta_jobs_pending')
      .on(t.runAfter)
      .where(sql`${t.status} = 'pending'`),
  ],
);

/**
 * The summary of a match per seat (#111 decisions 2, 5, 8): kept after the journal is deleted (#122, D93). Written
 * once per (match, seat): the primary key makes the meta step idempotent.
 */
export const matchResults = pgTable(
  'match_results',
  {
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    seat: smallint('seat').notNull(),
    /** Null for bots, and after an account is deleted (#109, D90). */
    userId: text('user_id'),
    place: smallint('place').notNull(),
    xp: integer('xp').notNull(),
    xpBreakdown: jsonb('xp_breakdown').notNull(),
    countedWin: boolean('counted_win').notNull(),
    countedProgress: boolean('counted_progress').notNull(),
    leagueEligible: boolean('league_eligible').notNull(),
    /** MatchFacts seat entry (integers only). */
    facts: jsonb('facts').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.seat] }),
    index('match_results_user').on(t.userId, t.createdAt),
  ],
);

/** XP and level per user (#111 decision 8; M5: XP keeps growing after level 30, `track_id` for seasons, D77). */
export const userProgress = pgTable('user_progress', {
  userId: text('user_id').primaryKey(),
  xpTotal: integer('xp_total').notNull().default(0),
  level: smallint('level').notNull().default(1),
  stars: integer('stars').notNull().default(0),
  trackId: text('track_id'),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

/**
 * State of the retention runner (#122): one row per rule (`failures` in a row, for the alert on the second) and the
 * row `runner`, whose `lease_until` lets one process run at a time and whose `last_run_at` keeps the run daily
 * across restarts. Neon's pooler keeps no session advisory locks (db/client.ts), so the lock is this lease.
 */
export const retentionState = pgTable('retention_state', {
  name: text('name').primaryKey(),
  failures: integer('failures').notNull().default(0),
  lastRunAt: at('last_run_at'),
  leaseUntil: at('lease_until'),
});

/**
 * Ledger of 16 concepts per user (#96 decision 1, D62): `shown` = hints sent, `done` = learned by the texts-v1 §3
 * «Засвоєно» rule. Keyed by user id only, so the guest merge of #109 (union of `done`, max of `shown`) and the
 * account deletion work by user.
 */
export const userLedger = pgTable(
  'user_ledger',
  {
    // Rows go with the user (guest cleanup, deletion); the #109 merge reads them before the guest is deleted.
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** L01–L16 (`LEDGER_CONCEPTS` of @rollisle/protocol). */
    concept: text('concept').notNull(),
    shown: smallint('shown').notNull().default(0),
    done: boolean('done').notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.concept] }),
    check('user_ledger_concept', sql`${t.concept} ~ '^L(0[1-9]|1[0-6])$'`),
    check('user_ledger_shown', sql`${t.shown} >= 0`),
  ],
);
