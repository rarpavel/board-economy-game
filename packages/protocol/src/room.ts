/**
 * Room lifecycle messages (spec v9 §12 «Кімната», D86, D87, D122; ADR 0006). Before the start a room is a waiting
 * room: members sit in lobby slots, the first one is the host. At the start the room draws the turn order, so a
 * member's engine seat is known only from the `welcome` message.
 *
 * Four ways in, each with its own options object:
 * - `create('match', CreateMatchOptions)`: a new room; the creator is the host.
 * - `create('match', CreateChallengeOptions)`: a challenge for its creator alone (spec §25 З950).
 * - `join('match', JoinByCodeOptions)`: a free slot in a waiting room found by its code.
 * - `joinById(matchId, JoinOptions)`: rejoin with the seat token from `joined` (ADR 0006 §2).
 */
import { MAX_LIMIT_MIN, MIN_LIMIT_MIN } from '@rollisle/engine';
import { z } from 'zod';

/** D86: 6 characters without look-alikes (no 0, O, 1, I, L, 2, Z, 5, S, 8, V; B and U stay). Codes are upper case. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRTUWXY34679';
export const ROOM_CODE_LENGTH = 6;
export const RoomCode = z
  .string()
  .length(ROOM_CODE_LENGTH)
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]+$`));

/** Spec §12 «Кількість гравців і боти»: 2–5 seats; free seats are taken by bots. */
export const MIN_ROOM_SEATS = 2;
export const MAX_ROOM_SEATS = 5;
/** Lobby slot of a member, 0-based; not the engine seat. */
export const LobbySlot = z
  .int()
  .min(0)
  .max(MAX_ROOM_SEATS - 1);

/** D122 «Ліміт партії»: 15–90 min (the engine's bounds), set in steps of 5 (ux-spec-v2 §6.2). */
export { MAX_LIMIT_MIN, MIN_LIMIT_MIN };
export const LIMIT_STEP_MIN = 5;

/** D122: the limit a room gets when the host leaves it: 40 min, 25 min on 5 players. */
export function defaultLimitMin(seats: number): number {
  return seats === 5 ? 25 : 40;
}

/** D143 «Навчальний темп»: the limit a room gets while a newcomer is in it: 20 min, 25 min on 5 players. */
export function learningLimitMin(seats: number): number {
  return seats === 5 ? 25 : 20;
}

export const CreateMatchOptions = z.strictObject({
  protocolVersion: z.int().min(1),
  /** Seats at the table, humans and bots together. */
  seats: z.int().min(MIN_ROOM_SEATS).max(MAX_ROOM_SEATS),
  /** D122 «Ліміт партії»; omitted = `defaultLimitMin(seats)`. */
  limitMin: z.int().min(MIN_LIMIT_MIN).max(MAX_LIMIT_MIN).optional(),
  /** D122 «Крок ходу»: 15–90 s; default 30. */
  stepSec: z.int().min(15).max(90).optional(),
  /** D122, Р6-К5 «Спокійний темп»: every timer ×2; the match clock and the bank stay. */
  calmPace: z.boolean().optional(),
  /** #96 decision 5: Settings → «Підказки» of this device; omitted = on. */
  hints: z.boolean().optional(),
  /**
   * #95 «Перша гра» (spec §3, D176): the server fixes the room (4 seats: the creator and 3 easy bots, 20 min, no human
   * timers, Builder given, hints mandatory) and ignores `seats`, `limitMin`, `stepSec`, `calmPace` and `hints`. Only for
   * an account that has not had its first game; otherwise the join is refused. Additive: a server before #95 rejects
   * the field, so clients send it only once the server is deployed.
   */
  preset: z.literal('firstGame').optional(),
});
export type CreateMatchOptions = z.infer<typeof CreateMatchOptions>;

/** «Випробування» (spec §25 З950); what each one is: `challenges.ts`. */
export const ChallengeId = z.enum(['group', 'build', 'debt', 'behind', 'duel', 'underdog']);
export type ChallengeId = z.infer<typeof ChallengeId>;

/**
 * Spec §25 З950: `create('match', CreateChallengeOptions)`. The server fixes the room, the table and the bots, starts
 * it on join and keeps it in memory only. A message of its own, so `CreateMatchOptions` stays as version 8 has it; a
 * server before З950 refuses it (400), so clients send it only once the server is deployed.
 */
export const CreateChallengeOptions = z.strictObject({
  protocolVersion: z.int().min(1),
  challenge: ChallengeId,
  /** #96 decision 5: Settings → «Підказки» of this device; omitted = on. */
  hints: z.boolean().optional(),
});
export type CreateChallengeOptions = z.infer<typeof CreateChallengeOptions>;

/** D122 «Крок ходу» and D27 «Особистий резерв» bounds, seconds. */
export const MIN_STEP_SEC = 15;
export const MAX_STEP_SEC = 90;
export const MAX_RESERVE_SEC = 180;

/**
 * Host settings of a waiting room (spec §12 «Налаштування кімнати», D122, D143; #68). The `lobby` message carries
 * the effective values; the host sends any subset with `{ type: 'settings' }`. Calm ×2 and the learning values are
 * applied by the room on top of these at the start (#66).
 */
export const RoomSettingsInput = z.strictObject({
  limitMin: z.int().min(MIN_LIMIT_MIN).max(MAX_LIMIT_MIN),
  stepSec: z.int().min(MIN_STEP_SEC).max(MAX_STEP_SEC),
  reserveSec: z.int().min(0).max(MAX_RESERVE_SEC),
  /** Р6-К5 «Спокійний темп». */
  calmPace: z.boolean(),
  /** Р4-К3 «Навчальний темп»: on by itself while a new player is in the room; the host may switch it (D143). */
  learningPace: z.boolean(),
  /** Р6-К5 «Без таймерів»: only with exactly one person in the room (solo with bots). */
  noTimers: z.boolean(),
});
export type RoomSettingsInput = z.infer<typeof RoomSettingsInput>;

export const JoinByCodeOptions = z.strictObject({
  protocolVersion: z.int().min(1),
  code: RoomCode,
  /** #96 decision 5: Settings → «Підказки» of this device; omitted = on. */
  hints: z.boolean().optional(),
});
export type JoinByCodeOptions = z.infer<typeof JoinByCodeOptions>;

/**
 * Watch a started match (`joinById(matchId, SpectateOptions)`): the spectator projection only (engine-draft §7,
 * D84). The matchId is a random UUID known to the members, so it works as the invitation.
 */
export const SpectateOptions = z.strictObject({
  protocolVersion: z.int().min(1),
  matchId: z
    .string()
    .regex(/^[\x21-\x7e]+$/)
    .min(1)
    .max(64),
  spectate: z.literal(true),
});
export type SpectateOptions = z.infer<typeof SpectateOptions>;

/** Spectators per match. */
export const MAX_SPECTATORS = 5;

/** Colyseus message type of host commands. */
export const HOST_MESSAGE = 'host';

/** A board skin of the cosmetics catalogue (`skin.ua`, `skin.island`, `skin.space`; #112, #117). */
export const RoomSkinId = z.string().regex(/^skin\.[a-z0-9_-]{1,32}$/);
export type RoomSkinId = z.infer<typeof RoomSkinId>;

/** #119 decision 6: the single-use token of `POST /api/items/{id}/trial` (24 random bytes, base64url). */
export const SkinTrialToken = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

/** D86: only the host, only before the start (kick, start, settings, skin). */
export const HostCommand = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('kick'), slot: LobbySlot }),
  z.strictObject({ type: z.literal('start') }),
  /** #68: any subset of the settings; the rest keep their values. */
  z.strictObject({ type: z.literal('settings'), settings: RoomSettingsInput.partial() }),
  /**
   * Scenario audit r2 group 1 M-4 (З111): the number of seats of a waiting room, never below the people in it or
   * the highest taken slot. Additive: the room answers with a new `lobby`.
   */
  z.strictObject({
    type: z.literal('seats'),
    seats: z.int().min(MIN_ROOM_SEATS).max(MAX_ROOM_SEATS),
  }),
  /**
   * #117 decision 5, #119 decision 6: the room's board skin. One the host owns, or with `trial` one they do not own,
   * for a solo match with bots only (D76, D208). Additive: the room answers with `roomSkin`.
   */
  z.strictObject({
    type: z.literal('skin'),
    skin: RoomSkinId,
    trial: SkinTrialToken.optional(),
  }),
  /**
   * Spec §25 З930: whether friends of the players may watch this match live. Off until the host turns it on, before
   * the start or during the match. Additive: the room answers with `watching`, and only a room that sent `watching`
   * takes it.
   */
  z.strictObject({ type: z.literal('watch'), allowed: z.boolean() }),
]);
export type HostCommand = z.infer<typeof HostCommand>;

/**
 * WebSocket close code of a member the host kicked. Colyseus reserves 4000–4010 (CloseCode: CONSENTED,
 * SERVER_SHUTDOWN, WITH_ERROR, FAILED_TO_RECONNECT, MAY_TRY_RECONNECT), so the room's own codes start at 4100.
 */
export const KICKED_CLOSE_CODE = 4101;
/** Close code when the waiting room expires before the start (D86: 30 min). */
export const ROOM_EXPIRED_CLOSE_CODE = 4102;
/** Close code of an old socket replaced by a newer connection of the same seat (ADR 0006 §2). */
export const REPLACED_CLOSE_CODE = 4103;
/**
 * Close code when the server shuts down for a deploy or restart (D81, #64): the match is saved; the client keeps its
 * seat, shows `ui.banner.serverRestore` and rejoins by matchId with backoff.
 */
export const SERVER_MOVING_CLOSE_CODE = 4104;
/**
 * Close code when this server lost the match to another machine (optimistic lock conflict on the journal, D81, #63).
 * The client keeps its seat and rejoins by matchId.
 */
export const MOVED_CLOSE_CODE = 4105;
/**
 * #237 (spec 129 decision 7, D208): close code of a member still in a web checkout when the held start went ahead
 * after 2 minutes; the slot was released like leaving before the start.
 */
export const PAYING_RELEASED_CLOSE_CODE = 4106;
/**
 * Spec §25 З930: close code of a friend who was watching: the host turned watching off, the match ended, or they may
 * not watch this table any more. The reason is never told apart.
 */
export const WATCH_ENDED_CLOSE_CODE = 4107;
