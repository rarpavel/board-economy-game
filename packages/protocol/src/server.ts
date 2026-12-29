/**
 * Room → client messages (ADR 0003 §2–6, spec §16 D18, D83, D84). Every message carries `type`, which is also
 * its Colyseus message type. State and events are already projected for the receiving viewer (§7, D84).
 */
import { REJECT_CODES } from '@rollisle/engine';
import { z } from 'zod';
import { HintMessage } from './ledger.ts';
import { ReactionId } from './reactions.ts';
import { RulesetConfig } from './config.ts';
import { AsciiId, ClientActionId, MatchId, NonNegInt, SeatId } from './primitives.ts';
import {
  LobbySlot,
  MAX_ROOM_SEATS,
  MAX_SPECTATORS,
  RoomCode,
  RoomSettingsInput,
  RoomSkinId,
} from './room.ts';
import { ProjectedState } from './state.ts';

/** What ran out, by the toast it gets (texts-v1 §4.12); `rolePick` has no toast but is still told. */
export const TIMEOUT_NOTICE_SCOPES = [
  'rolePick',
  'roll',
  'end',
  'jail',
  'buy',
  'card',
  'debt',
  'auction',
  'offer',
] as const;
export type TimeoutNoticeScope = (typeof TIMEOUT_NOTICE_SCOPES)[number];

/** Upper bound of a nick on the wire (the server's nick rules are stricter, #69). */
export const MAX_PLAYER_NICK = 64;

/** Who decides for a seat (#67). */
export const SEAT_CONTROLS = ['human', 'substitute', 'bot'] as const;
export type SeatControl = (typeof SEAT_CONTROLS)[number];

/** Room-side rejections that happen before the engine sees the action (ADR 0003 §3, D83). */
export const PROTOCOL_REJECT_CODES = [
  /** Failed the Zod schema. */
  'INVALID_MESSAGE',
  /** Frame above `MAX_FRAME_BYTES`. */
  'FRAME_TOO_LARGE',
  /** Token bucket 10/s, burst 20. */
  'RATE_LIMITED',
  /** `seatId` in the envelope is not the seat of this socket. */
  'NOT_YOUR_SEAT',
  /** The handler caught an error; the action is not applied. */
  'INTERNAL_ERROR',
  /** A host command (kick, start) from a member who is not the host (D86). */
  'NOT_HOST',
  /** The match is paused: the server could not save it for 5 min (D91, D123, #63). */
  'STORAGE_PAUSED',
] as const;
export type ProtocolRejectCode = (typeof PROTOCOL_REJECT_CODES)[number];

export const RejectionCode = z.enum([...REJECT_CODES, ...PROTOCOL_REJECT_CODES]);
export type RejectionCode = z.infer<typeof RejectionCode>;

/** JSON value with integers only (AGENTS.md: no floats on the wire). */
export type WireValue =
  string | number | boolean | null | readonly WireValue[] | { readonly [key: string]: WireValue };
export const WireValue: z.ZodType<WireValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.int(),
    z.boolean(),
    z.null(),
    z.array(WireValue),
    z.record(z.string(), WireValue),
  ]),
);

/** Engine `DomainEvent` after the viewer projection (D84). */
export const WireEvent = z.strictObject({
  type: z.string().min(1).max(64),
  payload: z.record(z.string(), WireValue).optional(),
});
export type WireEvent = z.infer<typeof WireEvent>;

/** Bound per `events` message; one action emits a handful of events. */
export const MAX_EVENTS_PER_MESSAGE = 64;

/** Seat token: printable ASCII, the same bound as `JoinOptions.seatToken`. */
const SeatToken = z
  .string()
  .regex(/^[\x21-\x7e]+$/)
  .max(128);

/** A deploy label: the git SHA (7–40 hex digits), or `dev` locally. It becomes the path `/b/<build>/`. */
export const ServerBuild = z.string().regex(/^(dev|[0-9a-f]{7,40})$/);

/** #112 decision 5: a cosmetic item id of one class, as in the catalogue of `@rollisle/skins` (`frame.first-shore`). */
const itemOf = (cls: string) => z.string().regex(new RegExp(`^${cls}\\.[a-z0-9-]{1,40}$`));

/**
 * #112 decision 5 (D182): what a player wears, as catalogue item ids; an empty slot is absent. Profile data: never in
 * the engine state or the journal, and no user id, so spectators may see it.
 */
export const Appearance = z.strictObject({
  frame: itemOf('frame').optional(),
  title: itemOf('title').optional(),
  pawnColor: itemOf('pawnColor').optional(),
  diceMaterial: itemOf('diceMaterial').optional(),
  pawnSet: itemOf('pawnSet').optional(),
});
export type Appearance = z.infer<typeof Appearance>;

/** Spec §25 З7: why a seat of a finished match with another human earned no league points (`leagueSkip`). */
export const LeagueSkipWhy = z.enum([
  'guest',
  'short',
  'ownTurns',
  'callFriend',
  'people',
  'device',
]);
export type LeagueSkipWhy = z.infer<typeof LeagueSkipWhy>;

export const ServerMessage = z.discriminatedUnion('type', [
  /**
   * First join only: the member's lobby slot and the seat token for `joinById(matchId, { seatToken })` (ADR 0006).
   * The token is sent once; the room keeps only its hash.
   */
  z.strictObject({
    type: z.literal('joined'),
    matchId: MatchId,
    slot: LobbySlot,
    seatToken: SeatToken,
  }),
  /** Waiting room (D86): sent to every member on each change, until the start. */
  z.strictObject({
    type: z.literal('lobby'),
    code: RoomCode,
    seats: z.int().min(2).max(MAX_ROOM_SEATS),
    host: LobbySlot,
    /** The receiving member's own slot. */
    you: LobbySlot,
    members: z
      .array(
        z.strictObject({
          slot: LobbySlot,
          connected: z.boolean(),
          /** D132: a player with no finished match; the badge is visible to everyone. */
          newcomer: z.boolean().optional(),
        }),
      )
      .max(MAX_ROOM_SEATS),
    /** #68: the effective settings (host values over the defaults, learning values while they are on). */
    settings: RoomSettingsInput.optional(),
    /** Р4-К3, D143: «Навчальний темп» came on by itself because of a newcomer (the host may switch it off). */
    learningAuto: z.boolean().optional(),
  }),
  /** After join: who the viewer is and the match config (sent once, not with every state). */
  z.strictObject({
    type: z.literal('welcome'),
    protocolVersion: z.int().min(1),
    matchId: MatchId,
    /** null = spectator. */
    seat: SeatId.nullable(),
    config: RulesetConfig,
  }),
  /**
   * The server build serving this room (#72 decision 5, D164): the git SHA set by the deploy, `dev` locally. Sent right
   * after `welcome` as its own message so clients of an older bundle, which do not listen for it, are unaffected. The
   * client finishes a match on the bundle of this build (`/b/<build>/`) and reloads to `/` between matches.
   */
  z.strictObject({ type: z.literal('build'), serverBuild: ServerBuild }),
  /**
   * #96: a ledger hint for this seat only (never to spectators or other seats); additive, older bundles ignore it.
   * The concept's params are in `ledger.ts`.
   */
  HintMessage,
  /**
   * #117 decision 5, #119: the board skin of this room, chosen by the host (`skin.ua` until they pick another). Sent
   * on join (waiting room, match and spectators) and whenever it changes; additive, older bundles draw `skin.ua`.
   */
  z.strictObject({ type: z.literal('roomSkin'), skin: RoomSkinId }),
  /** Full projected state: on join, rejoin and after a restore. */
  z.strictObject({ type: z.literal('state'), state: ProjectedState }),
  /**
   * Who plays each seat and whether its member is connected (#67, D97, D161): sent on join and whenever it changes.
   * `substitute` = the substitute bot plays a human's seat (`ui.banner.botPlays` for that player, «Бот-підміна» for
   * the others); `bot` = a bot from the lobby. Room facts, not hidden state: spectators get them too.
   */
  z.strictObject({
    type: z.literal('presence'),
    seq: NonNegInt,
    seats: z
      .array(
        z.strictObject({
          seat: SeatId,
          control: z.enum(SEAT_CONTROLS),
          connected: z.boolean(),
        }),
      )
      .max(MAX_ROOM_SEATS),
  }),
  /**
   * Scenario audit r2 group 2 H-2 (spec §25 З150): the seats whose person left with «Вийти» (D243) and is not waited
   * for; the substitute plays them. Sent before every `presence`. Room facts, spectators get them too. A message of its
   * own: an older client ignores a type it does not know, while a new key in strict `presence` would fail its parse.
   */
  z.strictObject({
    type: z.literal('leftSeats'),
    seq: NonNegInt,
    seats: z.array(SeatId).max(MAX_ROOM_SEATS),
  }),
  /**
   * Scenario audit group 3 H3: whose «Запас» runs down now, so every screen counts it down (the `timers` value is the
   * pool at its last change). Sent right after every `timers`; `seat` null = nobody's runs. `inMs` = ms until it
   * starts (free time and animation first), negative = it began that long ago. Relative, like `timers`. A message of
   * its own: an older client ignores a type it does not know, while a new key in `timers` would fail its parse.
   */
  z.strictObject({
    type: z.literal('zapasRun'),
    seq: NonNegInt,
    seat: SeatId.nullable(),
    inMs: z.int().min(-86_400_000).max(86_400_000),
  }),
  /**
   * Scenario audit r1 group 3 M1: the viewer's last events before a (re)join, oldest first, by the seq of the
   * action that made them, for the match journal only (no animation, no toast). Sent after `state` to a member or
   * spectator who joins or reconnects to a running match; a client that already wrote some of them skips those seqs.
   * At most MAX_EVENTS_PER_MESSAGE events in all.
   */
  z.strictObject({
    type: z.literal('history'),
    seq: NonNegInt,
    batches: z
      .array(z.strictObject({ seq: NonNegInt, events: z.array(WireEvent).min(1) }))
      .max(MAX_EVENTS_PER_MESSAGE)
      .refine((b) => b.reduce((n, x) => n + x.events.length, 0) <= MAX_EVENTS_PER_MESSAGE),
  }),
  /** Projected events of the action journaled at `seq`. */
  z.strictObject({
    type: z.literal('events'),
    seq: NonNegInt,
    events: z.array(WireEvent).max(MAX_EVENTS_PER_MESSAGE),
  }),
  /**
   * Running decision timers after the action at `seq` (engine-draft §5, D85). `msLeft` is relative, so clock skew
   * does not matter; a client ends its own countdown ~300 ms earlier. `clockMs` is the match clock (К8, D45).
   */
  z.strictObject({
    type: z.literal('timers'),
    seq: NonNegInt,
    clockMs: NonNegInt,
    limitMs: NonNegInt,
    deadlines: z
      .array(
        z.strictObject({
          scope: z.enum([
            'rolePick',
            'turnStep',
            'jailDecision',
            'awaitBuy',
            'debt',
            'cardChoice',
            'auction',
          ]),
          seat: SeatId.nullable(),
          msLeft: NonNegInt,
          /**
           * D114: the turn ends by itself at this deadline (nothing left to do after the roll), so it is no warning of
           * time running out (round 2 fix H16). Absent on any other deadline.
           */
          auto: z.literal(true).optional(),
        }),
      )
      .max(2),
    /**
     * «Запас» = reserve + bank of every seat, ms (D179, D261, #66); everyone sees everyone's, spectators too (D172).
     * Absent or empty in a match without timers.
     */
    zapas: z
      .array(z.strictObject({ seat: SeatId, msLeft: NonNegInt }))
      .max(MAX_ROOM_SEATS)
      .optional(),
    /** The turn budget once «Запас» is 0: 12 s, 24 s in the slow tempos, 12 s after the emergency limit (D219, D250). */
    turnBudgetMs: NonNegInt.nullable().optional(),
    /** What is left of the turn budget of the running turn; null while «Запас» lasts (D219, D253). */
    turnBudgetMsLeft: NonNegInt.nullable().optional(),
  }),
  /**
   * A room decision the events alone don't show (texts-v1 §4.12, issue #174): the action journaled at `seq` was a
   * timeout, or the emergency limit came (D220). Timeout `kind` maps to a `ui.toast.timeout.*` row: a turn step
   * before the roll is `roll`, after it `end`. `seat` is whose time ran out (null for an auction). An offer's
   * expiry goes only to its two sides.
   */
  z.strictObject({
    type: z.literal('notice'),
    seq: NonNegInt,
    notice: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('timeout'),
        scope: z.enum(TIMEOUT_NOTICE_SCOPES),
        seat: SeatId.nullable(),
      }),
      /** `sec` = the time per turn after the limit (12 s, also in the tempos, D250). */
      z.strictObject({ kind: z.literal('emergency'), sec: z.int().min(1).max(60) }),
      /**
       * D91, D123 (#63): the server could not save the match for 5 min; the match and its clock stand and actions
       * are rejected with STORAGE_PAUSED until `resumed` (texts-v1 `ui.banner.serverRestore`).
       */
      z.strictObject({ kind: z.literal('storagePause') }),
      /** Saving works again, or a solo pause ended (#68): decision timers restarted at full duration (D81). */
      z.strictObject({ kind: z.literal('resumed') }),
      /** The server is shutting down (deploy, restart): the socket closes with 4104 next; rejoin by matchId (#64). */
      z.strictObject({ kind: z.literal('serverMoving') }),
      /**
       * «Без таймерів» (#68 rule 2, D144): 3 min without an action of the player; the client asks «Продовжити?» and
       * answers with the seat command `continue`. Only to the player's own seat.
       */
      z.strictObject({ kind: z.literal('stillThere') }),
      /**
       * «Пауза в соло» (#68 rule 3, Р6-К4, D194): a match without other people stands (background, a dropped socket
       * or 10 min idle in «Без таймерів»): no timers, bots or clock. `resumed` ends it, with decision timers at full
       * duration. A pause over 30 min, or 60 min of pauses in all, ends the match (SYS_NO_HUMANS).
       */
      z.strictObject({ kind: z.literal('soloPause') }),
      /**
       * #99 decision 3 (D148): someone who opened the host's invite cannot join (the age gate); the host's client shows
       * «Гравець не може приєднатися» with no reason. Only to the host's own sockets; nothing about the invitee.
       */
      z.strictObject({ kind: z.literal('cannotJoin') }),
      /**
       * #99 «Покликати друга» (D19, D65): this socket's user has just taken a bot's seat. Only to that seat's own
       * sockets; the client shows the 3 «Твоя ситуація» cards (texts-v1 §4.6) from its projection. The room doubles
       * the seat's step timer for its first `turns` turns (the bank is not changed, spec §3 D65).
       */
      z.strictObject({ kind: z.literal('calledIn'), turns: z.int().min(1).max(2) }),
      /**
       * Network audit r1, scenario audit group 3 H1: this seat is back after a drop, and the substitute played
       * `turns` of its turns meanwhile. Only to that seat's returning socket, right after its welcome.
       */
      z.strictObject({ kind: z.literal('botPlayed'), turns: z.int().min(1).max(999) }),
      /**
       * Network audit r2 N5: the rematch these ready members voted for could not be made (no database, no slot that
       * takes rooms). To everyone at the table. `again` = the vote is open again and the client frees «Реванш»; false =
       * the last try, the results room closes as before. Additive, like the kinds above.
       */
      z.strictObject({ kind: z.literal('rematchFailed'), again: z.boolean() }),
    ]),
  }),
  /**
   * Rematch vote on the results screen (#93 decision 4), broadcast on every change: `ready` = seats of the finished
   * match whose members pressed «Реванш», `of` = humans still connected (bot seats are not counted), `msLeft` = what
   * is left of the 45 s window (spec §25 З11) (relative, like `timers`, so clock skew does not matter).
   */
  z.strictObject({
    type: z.literal('rematch'),
    ready: z.array(SeatId).max(MAX_ROOM_SEATS),
    of: z.int().min(0).max(MAX_ROOM_SEATS),
    msLeft: NonNegInt,
  }),
  /**
   * The rematch started (#93 decision 4): only to ready members. The client joins `roomId` with
   * `joinById(roomId, { protocolVersion, matchId: roomId })` and its session (#69); its seat is already there.
   */
  z.strictObject({ type: z.literal('rematchRoom'), roomId: MatchId }),
  /**
   * C14, D243: the only other person surrendered or left before the XP threshold; the remaining player is offered to
   * play on against the substitute bot so the match counts (card «Грати далі»). Only to that player's seat.
   */
  z.strictObject({ type: z.literal('playOnOffer'), seq: NonNegInt }),
  /**
   * #101 decision 1: a reaction of `seat`, broadcast to every member and spectator. `at` = server clock (epoch ms) when
   * the room accepted it, for ordering only; the client shows it on receipt. Not journaled.
   */
  z.strictObject({ type: z.literal('reaction'), seat: SeatId, id: ReactionId, at: NonNegInt }),
  /**
   * #110 decision 9: who sits at each human seat, for «Додати в друзі», «Заблокувати», «Поскаржитися» on the player
   * card and the results. Only to members with a seat (never to spectators); sent on join and whenever it changes.
   * Seats whose person is not known yet (no session, or not back after a restart) are absent. `nick` is null for a
   * 13–17 player (D191); `tag` is null until the user has a friend code (#110 decision 2). `userId` is the viewer's own
   * id at their seat and a seat reference of this match at the others (D771); the friends API takes it like an id.
   */
  z.strictObject({
    type: z.literal('players'),
    seats: z
      .array(
        z.strictObject({
          seat: SeatId,
          userId: AsciiId.min(1),
          nick: z.string().min(1).max(MAX_PLAYER_NICK).nullable(),
          tag: z.int().min(0).max(9999).nullable(),
        }),
      )
      .max(MAX_ROOM_SEATS),
  }),
  /**
   * Scenario audit r2 group 5 H-1 (spec §25 З109): the waiting-room slot of each human seat. «Гравець N» of a person
   * without a nick (13–17, D191) keeps the room's number (slot + 1) after the turn order reshuffles the seats. Sent
   * with `players` on join, to members with a seat. A separate message, so an older client ignores it.
   */
  z.strictObject({
    type: z.literal('seatSlots'),
    seats: z.array(z.strictObject({ seat: SeatId, slot: LobbySlot })).max(MAX_ROOM_SEATS),
  }),
  /**
   * #237 (spec 129 decision 7, D208): waiting-room members who are paying on the web (the lobby shows «в оплаті»).
   * Sent to members whenever the list or a held start changes; an empty list = nobody pays. `startInMs` is set while
   * the host's start waits for them: the match starts then, without whoever still pays; null = no start is waiting.
   * Additive message (protocol 8): older clients ignore it.
   */
  z.strictObject({
    type: z.literal('paying'),
    slots: z.array(LobbySlot).max(MAX_ROOM_SEATS),
    startInMs: NonNegInt.nullable(),
  }),
  /**
   * #115 decision 7: the weekly-league points this seat earned in the finished match, for the results line
   * «Ліга: +{points}». Only to that seat's members, once the meta job has written the results (a few seconds after
   * the end, while the results screen is open) and again to a member who rejoins then. Not sent when the seat earned
   * no points (not league-eligible, or under 50% own turns, D176). Additive message (protocol 8): older clients
   * ignore it.
   */
  z.strictObject({ type: z.literal('league'), points: z.int().min(1).max(3) }),
  /**
   * Scenario audit g6 G3-H1: what the finished match gave this seat, for the results screen: XP with the weekly
   * goals, the level it reached (null = the level stayed) and the achievement ids it unlocked. Only to that seat's
   * members, once the meta job has written the results, and again to a member who rejoins. Not sent without XP.
   * Additive message (protocol 8): older clients ignore it.
   */
  z.strictObject({
    type: z.literal('matchRewards'),
    xp: z.int().min(1).max(10_000),
    level: z.int().min(2).max(1_000).nullable(),
    unlocked: z.array(z.string().regex(/^[A-Z]\d{2}$/)).max(60),
  }),
  /**
   * З7 (spec §25): why this seat of a finished match with another human earned no weekly-league points, for the
   * results line instead of «Ліга: +N»: `guest` no linked sign-in, `short` the clock stopped too early, `ownTurns`
   * under half of its own turns, `callFriend` started with «Покликати друга», `people` fewer than two humans
   * counted, `device` one device (or one network without a friendship). Sent like `league`, never with it.
   * Additive message (protocol 8): older clients ignore it.
   */
  z.strictObject({
    type: z.literal('leagueSkip'),
    why: LeagueSkipWhy,
  }),
  /**
   * Retention audit r3 M1 (spec §25 З269): this seat's finished match gave no XP, and why, for the results line in
   * place of «+N XP»: `byBot` a bot played over half of its turns (it left the tab, its phone died). Sent like
   * `matchRewards`, never with it; a match left with «Вийти» or an early surrender sends nothing. Additive message
   * (protocol 8): older clients ignore it.
   */
  z.strictObject({ type: z.literal('xpZero'), why: z.enum(['byBot']) }),
  /**
   * Spec §25 З910: the field achievements the finished match unlocked for this seat. Sent like `matchRewards`, right
   * after it, and only when there are any: an older client has no text for these ids, so they never join
   * `matchRewards.unlocked`. Additive message (protocol 8): older clients ignore it.
   */
  z.strictObject({
    type: z.literal('fieldRewards'),
    unlocked: z
      .array(z.string().regex(/^F\d{2}$/))
      .min(1)
      .max(60),
  }),
  /**
   * D209, D224 (spec 106 decision 6): seats that play with personal ×2 timers (screen reader or «План»), for the
   * mark «Таймери ×2» every viewer sees. Sent to everyone when a seat is added and on join when not empty; a seat
   * stays in it for the rest of the match. Additive message (protocol 8): older clients ignore it.
   */
  z.strictObject({ type: z.literal('slow'), seats: z.array(SeatId).max(MAX_ROOM_SEATS) }),
  /**
   * D9: the money this seat's role gave it over the finished match, for the results line «Роль: +{amount}». Only to
   * that seat's members, when the match ends and again to a member who rejoins the results. Not sent when the role
   * gave nothing. Additive message (protocol 8): older clients ignore it.
   */
  z.strictObject({ type: z.literal('roleGain'), amount: z.int().min(1) }),
  /**
   * #97 decision 5: the level the bots of this room will play at (D120: the weakest member's level; easy in «Перша
   * гра»), read-only in the waiting room's settings. Sent to members with `lobby`. Additive message: older clients
   * ignore it.
   */
  z.strictObject({
    type: z.literal('lobbyBotLevel'),
    level: z.enum(['easy', 'intermediate', 'medium']),
  }),
  /**
   * Spec §25 З900 (D1160): the bots of this room will play at the expert level. Comes right after a `lobbyBotLevel` that
   * says `medium`, the highest level that message knows; the next `lobbyBotLevel` ends it. Additive message (protocol
   * 8): older clients ignore it.
   */
  z.strictObject({ type: z.literal('lobbyBotExpert') }),
  /**
   * Spec §25 З901 (D1161): the character of each expert bot, for its player card. Sent after `welcome`, only when the match
   * has expert bots. A seat a friend took over stays listed; the client shows it for bots only. Additive message
   * (protocol 8): older clients ignore it.
   */
  z.strictObject({
    type: z.literal('botStyles'),
    seats: z
      .array(z.strictObject({ seat: SeatId, style: z.enum(['cautious', 'trader', 'builder']) }))
      .max(MAX_ROOM_SEATS),
  }),
  /**
   * #112 decision 5 (D182): what the waiting-room members wear, by lobby slot, for the frame ring and the title under
   * the nick. Sent to members with `lobby` whenever a member joins or leaves; a member the room has no appearance for
   * is absent. Additive message (protocol 8): older clients ignore it.
   */
  z.strictObject({
    type: z.literal('lobbyAppearance'),
    members: z
      .array(z.strictObject({ slot: LobbySlot, appearance: Appearance }))
      .max(MAX_ROOM_SEATS),
  }),
  /**
   * Round-3 audit u4 M3: the waiting-room members' nicks by lobby slot, for the seat rows. Sent to members with
   * `lobby`; a member whose user the room does not know is absent. `nick` is null for a 13–17 player (D191, the
   * player's own client shows their own nick). Additive message: older clients ignore it.
   */
  z.strictObject({
    type: z.literal('lobbyNicks'),
    members: z
      .array(
        z.strictObject({
          slot: LobbySlot,
          nick: z.string().min(1).max(MAX_PLAYER_NICK).nullable(),
        }),
      )
      .max(MAX_ROOM_SEATS),
  }),
  /**
   * Scenario audit r4 group 5 H-1 (D438): the alias the others see a 13–17 player by in this room (D431), sent only
   * to that player with `lobbyNicks`, for «Інші бачать тебе як…». Additive message: older clients ignore it.
   */
  z.strictObject({
    type: z.literal('selfAlias'),
    nick: z.string().min(1).max(MAX_PLAYER_NICK),
  }),
  /**
   * #112 decision 5 (D182): what the human seats wear, for the frame ring on the avatar and the title on the player
   * card and the results (never in the match HUD). Sent to everyone, spectators too, at the start, on join and when a
   * member comes back; a seat the room has no appearance for is absent. Additive message (protocol 8).
   */
  z.strictObject({
    type: z.literal('appearance'),
    seats: z.array(z.strictObject({ seat: SeatId, appearance: Appearance })).max(MAX_ROOM_SEATS),
  }),
  /**
   * З466 (#99 «Реванш разом»): the friends who accepted a link into this match's rematch, in accept order, so the
   * whole table knows who joins. Sent to seats when a friend accepts and to a seat that comes back; `nick` is an alias
   * for a 13–17 player (D431) and null when the room does not know it. Additive message (protocol 8): older clients
   * ignore it.
   */
  z.strictObject({
    type: z.literal('rematchGuests'),
    nicks: z.array(z.string().min(1).max(MAX_PLAYER_NICK).nullable()).max(MAX_ROOM_SEATS),
  }),
  /**
   * Spec §25 З930: whether friends may watch this match now and how many are watching, to everyone who holds a seat
   * (waiting room and match), never to the watchers. `mine`: this member may switch it (`host` command `watch`). Not
   * sent where the server has watching off. Additive message (protocol 8): older clients ignore it.
   */
  z.strictObject({
    type: z.literal('watching'),
    allowed: z.boolean(),
    count: z.int().min(0).max(MAX_SPECTATORS),
    mine: z.boolean(),
  }),
  /**
   * Spec §25 З930: the people at the table for a friend who watches, only to that watcher. `nick` is there only for
   * the watcher's own friends; everyone else is null («Гравець N»), whatever the reason, so it tells nothing about
   * age, blocks or a hidden status. `slot` gives the seat its room colour. Additive message (protocol 8).
   */
  z.strictObject({
    type: z.literal('watchSeats'),
    seats: z
      .array(
        z.strictObject({
          seat: SeatId,
          slot: LobbySlot,
          nick: z.string().min(1).max(MAX_PLAYER_NICK).nullable(),
        }),
      )
      .max(MAX_ROOM_SEATS),
  }),
  /** The action was journaled at `seq`; a repeat of the same id gets the same answer (D18, D57). */
  z.strictObject({ type: z.literal('accepted'), clientActionId: ClientActionId, seq: NonNegInt }),
  /** The action was not applied. `clientActionId` is null when the envelope could not be read. */
  z.strictObject({
    type: z.literal('rejected'),
    clientActionId: ClientActionId.nullable(),
    code: RejectionCode,
  }),
]);
export type ServerMessage = z.infer<typeof ServerMessage>;
