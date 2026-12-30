/**
 * Match persistence (spec #62; spec v9 §16 «Стан партії», «Відновлення партії», D81, D82, D90, D93, D123; ADR 0006).
 * `matches` routes and owns a match, `journal` is the append-only action log, `snapshots` keeps only the latest
 * state per match (any earlier state is a replay of the journal), `match_seats` links seats to accounts. No user
 * ids, nicks or IPs go into `journal`, `snapshots` or `matches` (D90).
 */
import { sql } from 'drizzle-orm';
import {
  bigserial,
  char,
  boolean,
  date,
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
    /** #99 «Покликати друга» (D19, M4): a friend took a bot seat; no counted win, no league (meta/xp.ts). */
    callFriend: boolean('call_friend').notNull().default(false),
    /**
     * Scenario audit r4 g5 H-1 (D438): what scopes a 13–17 player's alias here (accounts/minor-alias.ts). A rematch
     * keeps the scope of the match it follows, so the same people see the same alias; null = this match's own id.
     */
    aliasScope: uuid('alias_scope'),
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
    /** #99: a «Покликати друга» friend's seat: the last journal seq before the friend took it from the bot. */
    joinedSeq: integer('joined_seq'),
    /**
     * D158, scenario audit r2 group 2 M-3: the person left with «Вийти» and did not come back; the last journal seq
     * before the leave. The meta step reads it: such a seat gets no XP (D176) and the last place.
     */
    leftSeq: integer('left_seq'),
    /**
     * #111 decision 5: keyed hash of the seat's user agent and IP at the start (device.ts), for the league's
     * «different devices»; cleared by the meta job once used.
     */
    deviceHash: text('device_hash'),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.seat] }),
    // З870: a player's matches (friends' status, «Недавні», the way back into a match) without reading every seat.
    index('match_seats_user')
      .on(t.userId)
      .where(sql`${t.userId} is not null`),
  ],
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
  /** Full server-side MatchState (deck order included): never leaves the server, never logged. lz4: migration 0040. */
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
    /** #115 decision 1: 3/2/1 by place (last 1, duel 3 and 1); null without a league place (D176). */
    leaguePoints: smallint('league_points'),
    /** #115: the match's finish, copied so the league reads one table by (user, finish). */
    finishedAt: at('finished_at'),
    /** MatchFacts seat entry (integers only). */
    facts: jsonb('facts').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.seat] }),
    index('match_results_user').on(t.userId, t.createdAt),
    index('match_results_user_finished').on(t.userId, t.finishedAt),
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

/**
 * Friends (#110, D183): mutual only. A friendship is one row per pair, the smaller id first. Requests expire after
 * 14 days; a decline blocks a new request to the same person for 14 days. Blocks are one-directional rows; every
 * check reads both directions. Reports stay when the reporter is deleted (`reporter` null).
 */
export const friendships = pgTable(
  'friendships',
  {
    userLo: text('user_lo')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userHi: text('user_hi')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    since: at('since').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userLo, t.userHi] }),
    // Byte order, as friends.ts `pair` compares in JS: the database's own collation (en_US) orders mixed-case ids
    // differently, and then accepting a friend request failed on this check for about half of the pairs.
    check('friendships_order', sql`${t.userLo} collate "C" < ${t.userHi} collate "C"`),
    index('friendships_hi').on(t.userHi),
  ],
);

export const FRIEND_REQUEST_SOURCES = ['after_game', 'code', 'link'] as const;
export const FRIEND_REQUEST_RESULTS = ['accepted', 'declined', 'expired', 'cancelled'] as const;

export const friendRequests = pgTable(
  'friend_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fromUser: text('from_user')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toUser: text('to_user')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    source: text('source').notNull(),
    matchId: uuid('match_id'),
    createdAt: at('created_at').notNull().defaultNow(),
    expiresAt: at('expires_at').notNull(),
    decidedAt: at('decided_at'),
    result: text('result'),
  },
  (t) => [
    check('friend_requests_source', sql`${t.source} in ('after_game', 'code', 'link')`),
    check(
      'friend_requests_result',
      sql`${t.result} is null or ${t.result} in ('accepted', 'declined', 'expired', 'cancelled')`,
    ),
    check('friend_requests_self', sql`${t.fromUser} <> ${t.toUser}`),
    // One open request per direction; an expired one is closed before a new one goes in.
    uniqueIndex('friend_requests_open')
      .on(t.fromUser, t.toUser)
      .where(sql`${t.decidedAt} is null`),
    index('friend_requests_to').on(t.toUser, t.createdAt),
    index('friend_requests_from').on(t.fromUser, t.createdAt),
  ],
);

export const blocks = pgTable(
  'blocks',
  {
    blocker: text('blocker')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blocked: text('blocked')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: at('created_at').notNull().defaultNow(),
    /**
     * Code security r4 L2 (D638): the alias scope of the room or match the block came from, so a 13–17 player is
     * listed by the name the blocker saw; null = none shared (an alias of the blocker's own list).
     */
    aliasScope: text('alias_scope'),
  },
  (t) => [
    primaryKey({ columns: [t.blocker, t.blocked] }),
    check('blocks_self', sql`${t.blocker} <> ${t.blocked}`),
    index('blocks_blocked').on(t.blocked),
  ],
);

/** Safety audit r1 H3 (D314): also the behaviour in a match and anything else, not only the nick. */
export const REPORT_KINDS = ['nick', 'request', 'invite', 'behavior', 'other'] as const;

export const reports = pgTable(
  'reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reporter: text('reporter').references(() => users.id, { onDelete: 'set null' }),
    targetUser: text('target_user').references(() => users.id, { onDelete: 'set null' }),
    /** The reported nick as it was, so a later rename or deletion does not lose the evidence. */
    targetNick: text('target_nick').notNull(),
    kind: text('kind').notNull(),
    matchId: uuid('match_id'),
    createdAt: at('created_at').notNull().defaultNow(),
    status: text('status').notNull().default('open'),
    /** When moderation actioned or dismissed it; the retention term of a decided report counts from here. */
    closedAt: at('closed_at'),
  },
  (t) => [
    check('reports_kind', sql`${t.kind} in ('nick', 'request', 'invite', 'behavior', 'other')`),
    check('reports_status', sql`${t.status} in ('open', 'actioned', 'dismissed')`),
    index('reports_status').on(t.status, t.createdAt),
  ],
);

export const MODERATION_ACTIONS = [
  'reset-nick',
  'lock-nick',
  'unlock-nick',
  'suspend',
  'unsuspend',
  'close-report',
] as const;

/**
 * Safety audit r1 H2 (D313): every moderation decision, so a later complaint or appeal can be answered: who decided,
 * when, about whom, what was done, why, and which report it answered. No retention rule yet: the term comes with the
 * lawyer's answer on appeals (#123).
 */
export const moderationLog = pgTable(
  'moderation_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    at: at('at').notNull().defaultNow(),
    /** Who decided (the operator's name as typed; one person today). */
    actor: text('actor').notNull(),
    targetUser: text('target_user').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    reason: text('reason').notNull(),
    reportId: uuid('report_id'),
    /** Until when a lock or a suspension holds; null for the other actions. */
    until: at('until'),
    /** D774: the nick rule a `reset-nick` answers, told to the player; null for the other actions and older rows. */
    rule: text('rule'),
  },
  (t) => [
    check(
      'moderation_log_action',
      sql`${t.action} in ('reset-nick', 'lock-nick', 'unlock-nick', 'suspend', 'unsuspend', 'close-report', 'correct-age')`,
    ),
    check('moderation_log_rule', sql`${t.rule} in ('insult', 'name', 'ad', 'staff', 'other')`),
    index('moderation_log_target').on(t.targetUser, t.at),
  ],
);

export const ENTITLEMENT_SOURCES = ['base', 'level', 'achievement', 'purchase', 'grant'] as const;
export const ENTITLEMENT_PLATFORMS = ['server', 'web', 'ios', 'android', 'steam'] as const;

/** #119 decision 1 (D72, ADR 0005): every owned cosmetic, rewards now and purchases later. A row is never deleted on refund. */
export const entitlements = pgTable(
  'entitlements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    source: text('source').notNull(),
    platform: text('platform').notNull(),
    transactionId: text('transaction_id'),
    status: text('status').notNull().default('active'),
    createdAt: at('created_at').notNull().defaultNow(),
    revokedAt: at('revoked_at'),
    revokeReason: text('revoke_reason'),
  },
  (t) => [
    check(
      'entitlements_source',
      sql`${t.source} in ('base', 'level', 'achievement', 'purchase', 'grant')`,
    ),
    check(
      'entitlements_platform',
      sql`${t.platform} in ('server', 'web', 'ios', 'android', 'steam')`,
    ),
    check('entitlements_status', sql`${t.status} in ('active', 'revoked')`),
    check('entitlements_revoked', sql`(${t.status} = 'revoked') = (${t.revokedAt} is not null)`),
    uniqueIndex('entitlements_active')
      .on(t.userId, t.itemId)
      .where(sql`${t.status} = 'active'`),
    // One grant per store transaction.
    uniqueIndex('entitlements_transaction')
      .on(t.platform, t.transactionId)
      .where(sql`${t.transactionId} is not null`),
    // З870: every item row of a player, revoked ones too (`entitlements_active` holds only the active).
    index('entitlements_user').on(t.userId),
  ],
);

/** #119 decision 4 (D71): «Хочу цей скін» while the shop is off; product data, kept without analytics consent. */
export const skinWants = pgTable(
  'skin_wants',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId] }), index('skin_wants_item').on(t.itemId)],
);

/** #119 decision 6 (D208): «Спробувати з ботами» per skin per local day (the user's time zone, #109). */
export const skinTrials = pgTable(
  'skin_trials',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    /** Local date `YYYY-MM-DD`. */
    day: text('day').notNull(),
    count: smallint('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.itemId, t.day] })],
);

/**
 * #119 decision 6: single-use token for one solo bots match with a skin the host does not own. Only the SHA-256 of
 * the token is stored; the room consumes it by setting `used_at`.
 */
export const skinTrialTokens = pgTable(
  'skin_trial_tokens',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    expiresAt: at('expires_at').notNull(),
    usedAt: at('used_at'),
  },
  (t) => [index('skin_trial_tokens_user').on(t.userId)],
);

/**
 * З830: who was deleted, so that a restored backup does not bring them back. Only the id (nobody's any more, so no
 * key to `users`) and the time; the VPS keeps the list outside the database (view `deletion_list`, migration 0039;
 * deploy/playtest/rollisle-backup). The nightly dump leaves these rows out. Rows go after DELETED_USER_KEEP_MS.
 */
export const deletedUsers = pgTable(
  'deleted_users',
  {
    id: text('id').primaryKey(),
    at: at('at').notNull(),
    /** A guest that went into an account (#109): it joins the list only once that account is deleted too. */
    mergedInto: text('merged_into'),
  },
  (t) => [index('deleted_users_at').on(t.at)],
);

export const INVITE_KINDS = ['link', 'code', 'call_friend', 'rematch', 'friend'] as const;
export type InviteKind = (typeof INVITE_KINDS)[number];

/**
 * #99 decision 1: an invite into a waiting room (`link`, `code`) or to a bot seat of a running match (`call_friend`,
 * single use). The id is the secret in the link (10 characters from crypto). No invitee data is stored.
 */
export const invites = pgTable(
  'invites',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: INVITE_KINDS }).notNull(),
    /** Colyseus roomId of the room the invite opens. */
    roomId: text('room_id').notNull(),
    /** `call_friend`: the match and the bot seat the friend takes. */
    matchId: uuid('match_id'),
    seat: smallint('seat'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: at('created_at').notNull().defaultNow(),
    expiresAt: at('expires_at').notNull(),
    usedAt: at('used_at'),
    /** #110 decision 7: `friend`: the friend invited to the room (their hub inbox shows it, 10 min). */
    toUser: text('to_user').references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [
    index('invites_created_by').on(t.createdBy),
    index('invites_expires_at').on(t.expiresAt),
    index('invites_to_user').on(t.toUser),
  ],
);
/** #112 decision 4 (D182): what the player wears; null = nothing (frame, title) or the base item (colour, dice, pawns). */
export const userAppearance = pgTable('user_appearance', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  frameId: text('frame_id'),
  titleId: text('title_id'),
  pawnColorId: text('pawn_color_id'),
  diceId: text('dice_id'),
  pawnSetId: text('pawn_set_id'),
  updatedAt: at('updated_at').notNull().defaultNow(),
});

/**
 * #100 decision 2: product events of players who agreed (texts-v1 §10). `user_pid` = HMAC-SHA256 of the user id with
 * ANALYTICS_PID_KEY, so the table cannot be joined back to `users`; no nick, email, age, IP or free text. Server
 * events have no session, platform, version or locale.
 */
export const analyticsEvents = pgTable(
  'analytics_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    ts: at('ts').notNull(),
    name: text('name').notNull(),
    userPid: text('user_pid'),
    sessionId: text('session_id'),
    platform: text('platform'),
    appVersion: text('app_version'),
    locale: text('locale'),
    accountWeek: text('account_week'),
    props: jsonb('props').notNull(),
  },
  (t) => [
    index('analytics_events_ts').on(t.ts),
    index('analytics_events_name_ts').on(t.name, t.ts),
    // D766: a deleted or merged player's events are found by the pid.
    index('analytics_events_user_pid').on(t.userPid),
  ],
);

/** #100 (D244): anonymous day counters (`age_gate_blocked`, consent answers): no ids at all. */
export const analyticsCounters = pgTable(
  'analytics_counters',
  {
    day: date('day', { mode: 'string' }).notNull(),
    name: text('name').notNull(),
    platform: text('platform').notNull(),
    n: integer('n').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.day, t.name, t.platform] })],
);

/** #113 decision 5: progress of each achievement; `unlocked_at` once `count` reached the target. */
export const userAchievements = pgTable(
  'user_achievements',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    achId: text('ach_id').notNull(),
    count: integer('count').notNull().default(0),
    unlockedAt: at('unlocked_at'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achId] })],
);

/** #113 decision 5: set-type progress (G14 roles, C07 groups) and per-friend counts (S08), one row per key. */
export const userAchievementSets = pgTable(
  'user_achievement_sets',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    achId: text('ach_id').notNull(),
    key: text('key').notNull(),
    value: integer('value').notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.userId, t.achId, t.key] })],
);

/**
 * #114: the 3 weekly goals of a user, slots 0–1 «Гра» and 2 «Разом», keyed by the ISO week of the user's time zone
 * (`meta/time.ts`). `keys` holds set progress (W07 roles); `replaced_from` marks the week's one replacement.
 */
export const userWeeklyGoals = pgTable(
  'user_weekly_goals',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    weekKey: text('week_key').notNull(),
    slot: smallint('slot').notNull(),
    goalId: text('goal_id').notNull(),
    target: integer('target').notNull(),
    progress: integer('progress').notNull().default(0),
    keys: text('keys')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    doneAt: at('done_at'),
    replacedFrom: text('replaced_from'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.weekKey, t.slot] })],
);

/** #115 decision 4: a player's league result of a finished week, written on the first read after it (summary card). */
export const leagueWeekSummaries = pgTable(
  'league_week_summaries',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    weekKey: text('week_key').notNull(),
    place: smallint('place').notNull(),
    points: integer('points').notNull(),
    matches: integer('matches').notNull(),
    top3: boolean('top3').notNull(),
    shownAt: at('shown_at'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.weekKey] })],
);

/**
 * #120 decision 2: a browser's Web Push subscription (the endpoint is the push service's URL for that browser). A
 * 404/410 from the push service or 5 failures in a row delete the row.
 */
export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    /** No longer written (З821); retention `pushUserAgents` empties old values. */
    userAgent: text('user_agent'),
    createdAt: at('created_at').notNull().defaultNow(),
    lastOkAt: at('last_ok_at'),
    failures: smallint('failures').notNull().default(0),
  },
  (t) => [
    uniqueIndex('push_subscriptions_endpoint').on(t.endpoint),
    index('push_subscriptions_user').on(t.userId),
  ],
);

/** #120 decision 8: the switches of Settings → Сповіщення; no row = all on (they matter only with a subscription). */
export const pushPrefs = pgTable('push_prefs', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  friends: boolean('friends').notNull().default(true),
  weekly: boolean('weekly').notNull().default(true),
  yourTurn: boolean('your_turn').notNull().default(true),
});

export const PUSH_KINDS = ['friendInvite', 'rematch', 'weekly'] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

/** #120 decision 5: pushes sent, for the day limits (D77); kept 30 days (retention `oldPushLog`). */
export const pushLog = pgTable(
  'push_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: PUSH_KINDS }).notNull(),
    sentAt: at('sent_at').notNull().defaultNow(),
  },
  (t) => [index('push_log_user_sent').on(t.userId, t.sentAt)],
);

export const CHECKOUT_STATUSES = ['open', 'paid', 'failed', 'cancelled', 'expired'] as const;
export type CheckoutStatus = (typeof CHECKOUT_STATUSES)[number];

/**
 * #237 decision 3 (spec 129): a web checkout started by `POST /api/purchases`. The waiver columns are the evidence of
 * D77/D208 (country, whether the checkbox was shown, when it was ticked). A row goes with the account (FK cascade).
 */
export const checkouts = pgTable(
  'checkouts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    provider: text('provider').notNull(),
    providerSessionId: text('provider_session_id').notNull(),
    status: text('status', { enum: CHECKOUT_STATUSES }).notNull().default('open'),
    country: char('country', { length: 2 }),
    waiverShown: boolean('waiver_shown').notNull(),
    waiverAcceptedAt: at('waiver_accepted_at'),
    createdAt: at('created_at').notNull().defaultNow(),
    closedAt: at('closed_at'),
  },
  (t) => [
    check(
      'checkouts_status',
      sql`${t.status} in ('open', 'paid', 'failed', 'cancelled', 'expired')`,
    ),
    check('checkouts_closed', sql`(${t.status} = 'open') = (${t.closedAt} is null)`),
    uniqueIndex('checkouts_provider_session').on(t.provider, t.providerSessionId),
    index('checkouts_user').on(t.userId, t.createdAt),
  ],
);

/** #237 decision 3: webhook events seen, so a retried or replayed event has no second effect. */
export const billingEvents = pgTable(
  'billing_events',
  {
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    kind: text('kind').notNull(),
    receivedAt: at('received_at').notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.eventId] })],
);
