/**
 * Better Auth tables (spec #69; spec v9 §12 «Акаунт», §16 «Акаунти й клієнти» D88, D90). Columns follow Better Auth
 * 1.7's core schema plus the anonymous plugin's `isAnonymous`; the property names are Better Auth's field names, so
 * the Drizzle adapter maps them without config. `nick` and `finishedMatches` are ours: the public name (never the
 * account's real name) and D118's «new player» count.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

const at = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    /** Better Auth's display name; for a guest it equals the nick. */
    name: text('name').notNull(),
    /** A guest gets a placeholder address that never receives mail (Better Auth's anonymous plugin). */
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow(),
    isAnonymous: boolean('is_anonymous').notNull().default(false),
    /** Public name in rooms and matches (D31, D173: ≤16 characters). */
    nick: text('nick').notNull(),
    /** Finished matches (D118, D132: 0 = newcomer). */
    finishedMatches: integer('finished_matches').notNull().default(0),
    /** Bot ladder (#97, Р4-К4): earned level of the player's solo matches with bots (easy | intermediate | medium). */
    botLevel: text('bot_level').notNull().default('easy'),
    /** Level locked in Settings, or null = auto; the ladder keeps updating `botLevel` underneath. */
    botLevelLock: text('bot_level_lock'),
    /** Losses in a row since the last win or step. */
    botLossStreak: smallint('bot_loss_streak').notNull().default(0),
    /**
     * #94 decision 3: for a 13–17 player, the first day of the month after the 18th birthday month (a month, never
     * the birth date); null = adult or unknown. #121 reads it for the D191 defaults.
     */
    minorUntil: date('minor_until', { mode: 'date' }),
    /** #109 decision 5: «Видалити акаунт» of an account; deleted for good at this time unless cancelled. */
    deletionAt: at('deletion_at'),
    /**
     * З830: when the last «Видалити акаунт» was undone, set by a trigger (migration 0039). A backup from the undo
     * window holds the old `deletionAt`: without this a restore would delete a player who changed their mind.
     */
    deletionUndoneAt: at('deletion_undone_at'),
    /** #109 decision 6, D184: IANA zone of the weekly meta; set at creation from the client, Europe/Kyiv by default. */
    timeZone: text('time_zone').notNull().default('Europe/Kyiv'),
    /** A requested change, effective from `time_zone_next_at` (the next local Monday 00:00 of the old zone). */
    timeZoneNext: text('time_zone_next'),
    timeZoneNextAt: at('time_zone_next_at'),
    /** Last change request: one per 30 days. */
    timeZoneChangedAt: at('time_zone_changed_at'),
    /**
     * #109 decision 4 (D165): how many guests were merged into this account; the XP of a guest is added only while
     * it is 0 («guest XP added once per account»).
     */
    guestMerges: smallint('guest_merges').notNull().default(0),
    /** #109 decision 2: when the guest first linked a login (it became an account with the same id). */
    linkedAt: at('linked_at'),
    /** #95 decision 1, D176: when the «Перша гра» preset started for this account (one per account); null = not yet. */
    firstGameAt: at('first_game_at'),
    /** #110: personal friend code (6 characters of the room-code alphabet), drawn on first use; null until then. */
    friendCode: text('friend_code').unique(),
    /** #110 (D183): the #1234 shown next to the nick in code search; not unique. */
    tag: smallint('tag'),
    /** #110 (D183): «Показувати, що я в мережі»; #121 sets false for 13–17. */
    showOnline: boolean('show_online').notNull().default(true),
    /** #110: last authenticated activity, written at most once a minute («був N днів тому»). */
    lastSeenAt: at('last_seen_at'),
    /** #119 decision 5 (D76): the last showcase offer on the results screen; at most one a week. */
    showcaseOfferAt: at('showcase_offer_at'),
    /** #100 (D244): when the player agreed to product analytics; null = no consent (nothing is collected). */
    analyticsConsentAt: at('analytics_consent_at'),
    /** #118 decision 5: the app language of the account for server texts (push, email, OG); null = not set yet. */
    locale: text('locale'),
    /**
     * Safety audit r1 C2 (D310): who may send a friend request: `all` (anyone with the code), `played` (only people
     * who shared a match with this player), `off` (nobody). Null = the default: `played` for 13–17, else `all`.
     */
    friendRequestsFrom: text('friend_requests_from'),
    /** Safety audit r1 H2 (D313): moderation fixed the nick; a typed nick is refused until then (a reroll is not). */
    nickLockedUntil: at('nick_locked_until'),
    /** D313: suspended by moderation: no joins, no friend requests or invites until then. */
    suspendedUntil: at('suspended_until'),
  },
  (t) => [
    check('users_bot_level', sql`${t.botLevel} in ('easy', 'intermediate', 'medium', 'expert')`),
    check(
      'users_bot_level_lock',
      sql`${t.botLevelLock} is null or ${t.botLevelLock} in ('easy', 'intermediate', 'medium', 'expert')`,
    ),
    check('users_bot_loss_streak', sql`${t.botLossStreak} >= 0`),
    check('users_locale', sql`${t.locale} is null or ${t.locale} in ('uk', 'en')`),
    check(
      'users_friend_requests_from',
      sql`${t.friendRequestsFrom} is null or ${t.friendRequestsFrom} in ('all', 'played', 'off')`,
    ),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    expiresAt: at('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow(),
    /** Emptied with `userAgent` 30 days after the sign-in (З821, retention `sessionDevices`). */
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [index('sessions_user_id').on(t.userId)],
);

export const accounts = pgTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The provider's tokens are never written (З821, auth.ts `NO_PROVIDER_TOKENS`). */
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: at('access_token_expires_at'),
    refreshTokenExpiresAt: at('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [index('accounts_user_id').on(t.userId)],
);

export const verifications = pgTable(
  'verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: at('expires_at').notNull(),
    createdAt: at('created_at').notNull().defaultNow(),
    updatedAt: at('updated_at').notNull().defaultNow(),
  },
  (t) => [index('verifications_identifier').on(t.identifier)],
);
