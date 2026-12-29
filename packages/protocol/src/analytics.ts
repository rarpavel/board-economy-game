/**
 * #100 product analytics (texts-v1 §10, D74, D186, D187, D244): one strict Zod schema of props per event. Never
 * carries age, nick, email, IP, free text or device ids: every string is an enum, an id of ours or a slug. Common
 * fields the server adds itself: `user_pid` (HMAC of the user id) and `account_week` (the account's time zone).
 */
import { z } from 'zod';
import { MatchId } from './primitives.ts';

export const PLATFORMS = ['web', 'pwa', 'ios', 'android', 'discord'] as const;
export const Platform = z.enum(PLATFORMS);
export type Platform = z.infer<typeof Platform>;

const Count = z.int().min(0).max(1_000_000);
const Small = z.int().min(0).max(100);
/**
 * Ids of ours, each in its own shape, so no field can hold a nick, an email or a user id: catalogue ids are
 * namespaced (`skin.ua`, `frame.gold`), invite ids are #99's 10 characters.
 */
// The class prefix may be camelCase (`pawnSet.island-crafts`, `diceMaterial.oak`, packages/skins/src/cosmetics.ts).
const ItemId = z.string().regex(/^[a-z][A-Za-z0-9]*(\.[a-z0-9_-]{1,32})+$/);
const SkinId = z.string().regex(/^skin\.[a-z0-9_-]{1,32}$/);
const InviteId = z.string().regex(/^[0-9A-Za-z]{10}$/);
const Store = z.enum(['web', 'app_store', 'google_play', 'steam', 'discord']);
const PriceTier = z.string().regex(/^t[0-9]{1,2}$/);
/** Buffered events may wait up to 24 h on the device (decision 4); older ones are refused. */
export const MAX_EVENT_AGE_MS = 25 * 60 * 60 * 1000;
const Concept = z.string().regex(/^L(0[1-9]|1[0-6])$/);
const Mode = z.enum(['first_game', 'solo', 'room']);
/** Where a tap or a view happened: the hub destinations, the match and the steps before the app. */
export const SCREENS = [
  'onboarding',
  'play',
  'friends',
  'league',
  'skins',
  'profile',
  'settings',
  'match',
  'results',
] as const;
const Screen = z.enum(SCREENS);
/** A test id: lower-case words with `-`, and no run of 8+ digits or hex that could be an id of a player or a match. */
const TapTarget = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,47}$/)
  .refine((v) => {
    const bare = v.replaceAll('-', '');
    return !(/[0-9]/.test(bare) && /[0-9a-f]{8,}/.test(bare));
  }, 'looks like an id');

/** Props per event name. `server` events are written by the game server only; a client batch with one is refused. */
export const EVENT_PROPS = {
  app_open: z.strictObject({
    is_new: z.boolean(),
    days_since_last: Count.nullable(),
    entry: z.enum(['direct', 'invite', 'push', 'discord']),
  }),
  onboarding_step: z.strictObject({
    step: z.enum(['lang', 'age', 'nick', 'fork', 'first_offer']),
    action: z.enum(['shown', 'done', 'skip']),
    fork_answer: z.enum(['yes', 'no']).optional(),
  }),
  game_start: z.strictObject({
    match_id: MatchId,
    mode: Mode,
    humans: Small,
    bots: Small,
    newbies: Small,
    limit_min: Count,
    tempo: z.enum(['normal', 'learning', 'calm', 'no_timers']),
    skin_id: SkinId,
    is_host: z.boolean(),
    via_invite: z.boolean(),
    is_first_match: z.boolean(),
    is_newbie: z.boolean(),
  }),
  game_end: z.strictObject({
    match_id: MatchId,
    place: Small,
    players: Small,
    reason: z.enum(['clock', 'last_standing', 'no_humans']),
    emergency_time: z.boolean(),
    real_min: Count,
    clock_min: Count,
    rounds: Count,
    xp: Count,
    league_counted: z.boolean(),
    own_moves_share: z.int().min(0).max(10_000),
    is_first_match: z.boolean(),
    is_newbie: z.boolean(),
    // Plan «Аналітика гравців»: how the seat played and how it went out, from the match facts (#111). Optional, so
    // events written before them still read.
    exit: z.enum(['finished', 'bankrupt', 'bankrupt_left', 'surrender', 'leave']).optional(),
    rounds_played: Count.optional(),
    properties_bought: Count.optional(),
    levels_built: Count.optional(),
    mortgages: Count.optional(),
    auctions_won: Count.optional(),
    trades_completed: Count.optional(),
  }),
  game_leave: z.strictObject({
    match_id: MatchId,
    kind: z.enum(['surrender', 'leave']),
    round: Count,
  }),
  hint_shown: z.strictObject({
    concept: Concept,
    has_button: z.boolean(),
    mode: Mode,
    target: z.enum(['bot', 'human']).optional(),
    draft: z.enum(['cash', 'swap']).optional(),
  }),
  hint_action: z.strictObject({
    concept: Concept,
    has_button: z.boolean(),
    mode: Mode,
    target: z.enum(['bot', 'human']).optional(),
    draft: z.enum(['cash', 'swap']).optional(),
  }),
  trade_result: z.strictObject({
    match_id: MatchId,
    source: z.enum(['hint_L04', 'manual', 'debt']),
    counterparty: z.enum(['bot', 'human']),
    result: z.enum(['accepted', 'declined', 'expired', 'countered', 'cancelled']),
  }),
  rules_card_view: z.strictObject({
    card: z.enum([
      'room_1',
      'room_2',
      'room_3',
      'room_4',
      'goal',
      'diff',
      'remind_1',
      'remind_2',
      'remind_3',
      'situation_1',
      'situation_2',
      'situation_3',
      'why',
      'whats_new',
    ]),
    action: z.enum(['view', 'skip']),
  }),
  glossary_open: z.strictObject({
    source: z.enum(['menu', 'settings', 'longpress']),
    // З491: «Як грати» opens all 20 terms at once, so the list sends no term.
    term: z.int().min(1).max(20).optional(),
  }),
  rematch: z.strictObject({
    match_id: MatchId,
    ready: Small,
    of: Small,
    started: z.boolean(),
  }),
  invite_created: z.strictObject({
    kind: z.enum(['link', 'code', 'call_friend']),
    invite_id: InviteId,
  }),
  invite_opened: z.strictObject({
    invite_id: InviteId,
    in_app_browser: z.boolean(),
    new_user: z.boolean(),
  }),
  invite_first_roll: z.strictObject({
    invite_id: InviteId,
    // Only when the inviter agreed to statistics too (З824).
    inviter_pid: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  }),
  friend_request: z.strictObject({ source: z.enum(['after_game', 'code', 'link']) }),
  friend_added: z.strictObject({ source: z.enum(['after_game', 'code', 'link']) }),
  block: z.strictObject({ target: z.enum(['nick', 'request', 'invite']) }),
  report: z.strictObject({ target: z.enum(['nick', 'request', 'invite']) }),
  account_linked: z.strictObject({
    method: z.enum(['google', 'apple', 'email', 'discord']),
    merged_guest: z.boolean(),
  }),
  push_permission: z.strictObject({ result: z.enum(['granted', 'denied', 'dismissed']) }),
  level_up: z.strictObject({ level: Count }),
  achievement: z.strictObject({ ach_id: ItemId }),
  weekly_goal_done: z.strictObject({ goal_id: ItemId }),
  cosmetic_equip: z.strictObject({
    slot: z.enum(['frame', 'title', 'color', 'dice']),
    item_id: ItemId,
  }),
  showcase_view: z.strictObject({ skin_id: SkinId }),
  showcase_try: z.strictObject({ skin_id: SkinId }),
  showcase_want: z.strictObject({ skin_id: SkinId }),
  store_view: z.strictObject({ sku: ItemId, store: Store, price_tier: PriceTier }),
  purchase: z.strictObject({ sku: ItemId, store: Store, price_tier: PriceTier }),
  refund: z.strictObject({ sku: ItemId, store: Store, price_tier: PriceTier }),
  // Re-audit r3 i4 M2: what a match's board decided about its own quality (client/src/board/autoPower.ts).
  board_power: z.strictObject({
    step: z.int().min(0).max(2),
    median_ms: z.int().min(0).max(1000),
    p95_ms: z.int().min(0).max(1000),
    capped: z.boolean(),
  }),
  // Plan «Аналітика гравців» (22.12): where players tap. The client counts taps and sends one event per screen and
  // target a minute, never one per tap. `target` is the element's test id (a constant of the code, never user text).
  ui_tap: z.strictObject({ screen: Screen, target: TapTarget, n: z.int().min(1).max(10_000) }),
  // Which island cells players open (board, holdings list or «План»), and whether it was their own turn.
  cell_tap: z.strictObject({
    cell: z.int().min(0).max(63),
    own_turn: z.boolean(),
    n: z.int().min(1).max(10_000),
  }),
  screen_view: z.strictObject({ screen: Screen }),
  discord_activity_start: z.strictObject({
    guild_size_bucket: z.enum(['1', '2-5', '6-20', '21-100', '100+']),
  }),
} as const;

export type EventName = keyof typeof EVENT_PROPS;
export const EVENT_NAMES = Object.keys(EVENT_PROPS) as EventName[];

/** Written by the game server only (it knows them first-hand); spec 100 decision 3. */
export const SERVER_EVENTS: ReadonlySet<EventName> = new Set<EventName>([
  'game_start',
  'game_end',
  'rematch',
  'trade_result',
  'invite_created',
  'invite_first_roll',
  'friend_request',
  'friend_added',
  'block',
  'report',
  'account_linked',
  'level_up',
  'achievement',
  'weekly_goal_done',
  'cosmetic_equip',
  'showcase_want',
  'purchase',
  'refund',
]);

export type EventProps<N extends EventName> = z.infer<(typeof EVENT_PROPS)[N]>;

/** One client event: when it happened (buffered events keep their own time), the client session and its context. */
const clientEvent = <N extends EventName>(name: N) =>
  z.strictObject({
    name: z.literal(name),
    ts: z.int().min(0),
    session_id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    platform: Platform,
    app_version: z.string().regex(/^[0-9A-Za-z.+_-]{1,32}$/),
    locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/),
    props: EVENT_PROPS[name],
  });

const CLIENT_NAMES = EVENT_NAMES.filter((n) => !SERVER_EVENTS.has(n));
const clientEvents = CLIENT_NAMES.map((n) => clientEvent(n));

export const ClientEvent = z.discriminatedUnion(
  'name',
  clientEvents as unknown as [
    ReturnType<typeof clientEvent<EventName>>,
    ...ReturnType<typeof clientEvent<EventName>>[],
  ],
);
export type ClientEvent = z.infer<typeof ClientEvent>;

export const MAX_EVENTS_PER_BATCH = 50;
/** `POST /api/events`: one bad event refuses the whole batch (spec 100 decision 3). */
export const EventBatch = z.strictObject({
  events: z.array(ClientEvent).min(1).max(MAX_EVENTS_PER_BATCH),
});
export type EventBatch = z.infer<typeof EventBatch>;

/**
 * Anonymous day counters (D244): `age_gate_blocked` (under 13, no ids at all) and the answer of the consent screen,
 * the only signal sent before consent and only with `platform`.
 */
export const COUNTER_NAMES = [
  'age_gate_blocked',
  'consent_granted',
  'consent_declined',
  'consent_later',
] as const;
export const CounterName = z.enum(COUNTER_NAMES);
export type CounterName = z.infer<typeof CounterName>;
export const CounterBody = z.strictObject({ platform: Platform });
