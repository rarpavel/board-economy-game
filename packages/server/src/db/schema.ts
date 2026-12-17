/**
 * Match persistence (spec #62; spec v9 §16 «Стан партії», «Відновлення партії», D81, D82, D90, D93, D123; ADR 0006).
 * `matches` routes and owns a match, `journal` is the append-only action log, `snapshots` keeps only the latest
 * state per match (any earlier state is a replay of the journal), `match_seats` links seats to accounts. No user
 * ids, nicks or IPs go into `journal`, `snapshots` or `matches` (D90).
 */
import { sql } from 'drizzle-orm';
import {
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
