/**
 * Client view of one room, built only from parsed server messages (ADR 0003, ADR 0006). Pure: no sockets, no clock,
 * so every transition is unit-tested.
 */
import type { ServerMessage } from '@rollisle/protocol';
import type { BotLevel } from './botLevel.ts';
import type { Seat } from '../match/trade.ts';
import { noteClosed, settleClosed, type ClosedOffers } from '../match/tradeRepeat.ts';
import {
  newWaitClock,
  noteSent,
  noteWaits,
  type SentOffers,
  type TradeWaits,
  type WaitClock,
} from '../match/tradeWait.ts';

type Msg<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

/** З7: the `leagueSkip` reasons of the protocol. */
export type LeagueSkipWhy = Extract<ServerMessage, { type: 'leagueSkip' }>['why'];
/** g6 G3-H1: the room's `matchRewards`. */
export type MatchRewardsMsg = Extract<ServerMessage, { type: 'matchRewards' }>;

export interface RoomSession {
  readonly matchId: string;
  /** Lobby slot from `joined`, or from the stored seat on rejoin. */
  readonly slot: number | null;
  readonly lobby: Msg<'lobby'> | null;
  readonly welcome: Msg<'welcome'> | null;
  readonly state: Msg<'state'>['state'] | null;
  /** Who plays each seat and who is connected (#67): the substitute's banner, toast and seat badges. */
  readonly presence: Msg<'presence'> | null;
  readonly timers: Msg<'timers'> | null;
  /** Scenario audit group 3 H3: whose «Запас» runs down now (after the latest `timers`). */
  readonly zapasRun: Msg<'zapasRun'> | null;
  /** Scenario audit r2 group 2 H-2: seats left with «Вийти» (D243), not waited for. */
  readonly leftSeats: Msg<'leftSeats'> | null;
  /** Group 3 M1: the events before this (re)join, for the match journal only. */
  readonly history: Msg<'history'> | null;
  readonly lastRejection: Msg<'rejected'> | null;
  /** Scenario audit r1 group 2 H1: this seat's rejected or expired offers, for «the same offer again». */
  readonly closedOffers: ClosedOffers;
  /** Code audit r3 rules M1 (З191): this seat's waits before a new offer to the same seat. */
  readonly tradeWaits: TradeWaits;
  /** З191: when the room last took this seat's offer or counter to each seat (closes the sent draft). */
  readonly sentOffers: SentOffers;
  /** З191: when the waits seen in this match end on this device; one per session, so a remount keeps them. */
  readonly waitClock: WaitClock;
  /** The newest room notice (texts-v1 §4.12 toasts, issue 174). */
  readonly lastNotice: Msg<'notice'> | null;
  /** The server could not save the match: it stands until `resumed` (D91, D123, #63). */
  readonly storagePaused: boolean;
  /** «Пауза в соло» (#68): the match stands until `resumed`. */
  readonly soloPaused: boolean;
  /** «Без таймерів» asked «Продовжити?» (#68); an action, `resumed` or the answer clears it. */
  readonly stillThere: boolean;
  /** The newest rematch count on the results screen (#93 decision 4); null until someone votes. */
  readonly rematch: Msg<'rematch'> | null;
  /** З466: friends who join the rematch, by nick (null = not known). */
  readonly rematchGuests: readonly (string | null)[];
  /** C14 / D243: the other human left early; the card «Грати далі» shows until the player closes it. */
  readonly playOn: Msg<'playOnOffer'> | null;
  /** #96: the newest ledger hint for this seat (only this seat receives it); the hint card times it out. */
  readonly hint: Msg<'hint'> | null;
  /** issue 101: the newest reactions, oldest first (a bubble lasts 2.5 s, so a few are enough). */
  readonly reactions: readonly Msg<'reaction'>[];
  /** The waiting room had a newcomer (D132): the role pick marks the «Проста» roles (Р6-К7). A rejoin has it from the device (З633). */
  readonly newcomerRoom: boolean;
  /** issue 99 «Покликати друга»: this session took a bot's seat mid-match; «Твоя ситуація» shows once. */
  readonly calledIn: boolean;
  /** Scenario audit group 3 H1: back after a drop, the substitute played this seat's turns meanwhile. */
  readonly botPlayed: Msg<'notice'> | null;
  /** Network audit r2 N5: the rematch this seat voted for could not be made; the vote is open again. */
  readonly rematchFailed: Msg<'notice'> | null;
  /** Issue 110 decision 9: who sits at each human seat (absent until seen), for the player card and results. */
  readonly players: Msg<'players'>['seats'];
  /** Scenario audit r2 group 5 H-1: the waiting-room slot of each human seat (empty from an older server). */
  readonly seatSlots: Msg<'seatSlots'>['seats'];
  /** Issue 237: waiting-room members paying on the web («в оплаті») and whether the host's start waits for them. */
  readonly paying: Omit<Msg<'paying'>, 'type'>;
  /** Issue 115 decision 7: this seat's league points in the finished match («Ліга: +N»); null = none (yet). */
  readonly leaguePoints: number | null;
  /** З7: why the match gave this seat no league points (another human played it); null = no line. */
  readonly leagueSkip: LeagueSkipWhy | null;
  /** g6 G3-H1: what the match gave this seat (XP, a new level, achievements); null until the room says. */
  readonly matchRewards: MatchRewardsMsg | null;
  /** З910: the field achievements the match unlocked (`fieldRewards`). */
  readonly fieldRewards: readonly string[];
  /** Retention audit r3 M1 (З269): why the finished match gave this seat no XP; null = it gave some, or not known. */
  readonly xpZero: Extract<ServerMessage, { type: 'xpZero' }>['why'] | null;
  /** D9: the money this seat's role gave it in the finished match («Роль: +N»); null = nothing (yet). */
  readonly roleGain: number | null;
  /** D209: seats with personal ×2 timers («Таймери ×2»), from the room's `slow`. */
  readonly slowSeats: readonly number[];
  /** Issues 117/119: the board skin the host chose for this room (`roomSkin`); `skin.ua` until the room says. */
  readonly roomSkin: string;
  /** Issue 112 decision 5: what the waiting-room members wear, by lobby slot (frame ring, title under the name). */
  readonly lobbyAppearance: Msg<'lobbyAppearance'>['members'];
  /** Round-3 audit u4 M3: the waiting-room members' nicks by slot (null = a 13–17 player, D191). */
  readonly lobbyNicks: Msg<'lobbyNicks'>['members'];
  /** Scenario audit r4 g5 H-1 (D438): the alias the others see this 13–17 player by (`selfAlias`); null = none. */
  readonly selfAlias: string | null;
  /** Issue 97 decision 5: the level of this room's bots (`lobbyBotLevel`); null until the room says. */
  readonly lobbyBotLevel: BotLevel | null;
  /** Spec §25 З901: the characters of the expert bots, from the room's `botStyles`. */
  readonly botStyles: Msg<'botStyles'>['seats'];
  /** Issue 112 decision 5: what the human seats wear (frame ring; title on the player card and the results). */
  readonly appearance: Msg<'appearance'>['seats'];
  /** З930: whether friends may watch this match, how many do and whether this player may switch it; null = no such room. */
  readonly watching: Omit<Msg<'watching'>, 'type'> | null;
  /** З930: a watcher's people at the table (nick only for their own friends); empty for a player. */
  readonly watchSeats: Msg<'watchSeats'>['seats'];
}

/** Reactions kept for bubbles: at most one per member per 2 s, so 8 covers a full room. */
const MAX_REACTIONS = 8;

export function emptySession(matchId: string): RoomSession {
  return {
    matchId,
    slot: null,
    lobby: null,
    welcome: null,
    state: null,
    presence: null,
    timers: null,
    zapasRun: null,
    leftSeats: null,
    history: null,
    lastRejection: null,
    closedOffers: {},
    tradeWaits: {},
    sentOffers: {},
    waitClock: newWaitClock(),
    lastNotice: null,
    storagePaused: false,
    soloPaused: false,
    stillThere: false,
    rematch: null,
    rematchGuests: [],
    playOn: null,
    hint: null,
    reactions: [],
    newcomerRoom: false,
    calledIn: false,
    botPlayed: null,
    rematchFailed: null,
    players: [],
    seatSlots: [],
    paying: { slots: [], startInMs: null },
    leaguePoints: null,
    leagueSkip: null,
    matchRewards: null,
    fieldRewards: [],
    xpZero: null,
    roleGain: null,
    slowSeats: [],
    roomSkin: 'skin.ua',
    lobbyAppearance: [],
    lobbyNicks: [],
    selfAlias: null,
    lobbyBotLevel: null,
    botStyles: [],
    appearance: [],
    watching: null,
    watchSeats: [],
  };
}

/**
 * Network audit r2 N11: the session after a rejoin of the same room. Like the SDK's own reconnect, the new welcome and
 * state land on the session the screen holds, so the match screen stays mounted (an open trade draft, a sheet, the
 * board) instead of starting over from an empty session that is not yet a match.
 */
export function rejoinedSession(
  held: RoomSession | null,
  matchId: string,
  messages: readonly ServerMessage[],
  /** З633: what this device remembers of the waiting room; a page that was reloaded holds no session. */
  newcomerRoom = false,
): RoomSession {
  // The seq-guarded pictures go: after a restart the room can be back at an earlier seq (D167), and its new presence,
  // timers and «Запас» run would be dropped as older than the held ones.
  const base =
    held !== null && held.matchId === matchId
      ? { ...held, presence: null, timers: null, zapasRun: null, leftSeats: null, hint: null }
      : { ...emptySession(matchId), newcomerRoom };
  return messages.reduce(applyMessage, base);
}

/**
 * Network audit r1 H1: a reconnect in place sends `welcome` again with the same match config as a new object. The
 * board is built from the config, so a new object rebuilt the Pixi app under a live view («Щось зламалось»). The
 * same content keeps the held config object; the welcome itself is still new (its full state resets the queue).
 */
function sameConfig(held: Msg<'welcome'> | null, next: Msg<'welcome'>): Msg<'welcome'> {
  if (held === null || held.matchId !== next.matchId || held.config === next.config) return next;
  return JSON.stringify(held.config) === JSON.stringify(next.config)
    ? { ...next, config: held.config }
    : next;
}

/** З1000: the device went to another person of the same match: what the session keeps for one seat goes. */
function ofAnotherSeat(s: RoomSession): RoomSession {
  return {
    ...s,
    closedOffers: {},
    tradeWaits: {},
    sentOffers: {},
    waitClock: newWaitClock(),
    lastRejection: null,
    hint: null,
  };
}

/** Applies one server message. Messages of another match are ignored. */
export function applyMessage(s: RoomSession, msg: ServerMessage): RoomSession {
  switch (msg.type) {
    case 'joined':
      return msg.matchId === s.matchId ? { ...s, slot: msg.slot } : s;
    case 'lobby':
      return {
        ...s,
        slot: msg.you,
        lobby: msg,
        newcomerRoom: msg.members.some((m) => m.newcomer === true),
      };
    case 'welcome':
      // A new welcome (rejoin) starts from the room's current picture; a pause is sent again if it still holds.
      return msg.matchId === s.matchId
        ? {
            ...(s.welcome !== null && s.welcome.seat !== msg.seat ? ofAnotherSeat(s) : s),
            welcome: sameConfig(s.welcome, msg),
            lobby: null,
            storagePaused: false,
            soloPaused: false,
            stillThere: false,
          }
        : s;
    case 'build':
      // #72: read by the bundle-per-build redirect; the session does not change.
      return s;
    case 'hint':
      return { ...s, hint: msg };
    case 'state':
      // A state can only be older than the one held after a restore; the room always sends the newest.
      return {
        ...s,
        state: msg.state,
        closedOffers: settleClosed(
          s.closedOffers,
          msg.state,
          (s.welcome?.seat ?? null) as Seat | null,
          s.welcome?.config,
        ),
      };
    case 'presence':
      return s.presence !== null && msg.seq < s.presence.seq ? s : { ...s, presence: msg };
    case 'timers':
      return s.timers !== null && msg.seq < s.timers.seq ? s : { ...s, timers: msg };
    case 'zapasRun':
      return s.zapasRun !== null && msg.seq < s.zapasRun.seq ? s : { ...s, zapasRun: msg };
    case 'leftSeats':
      return s.leftSeats !== null && msg.seq < s.leftSeats.seq ? s : { ...s, leftSeats: msg };
    case 'history':
      return { ...s, history: msg };
    case 'rejected':
      return { ...s, lastRejection: msg };
    case 'notice':
      // §4.12 toasts (issue 174); a storage pause holds until `resumed` (#63).
      if (msg.notice.kind === 'storagePause') return { ...s, lastNotice: msg, storagePaused: true };
      // `resumed` ends a storage pause or a solo pause (#68).
      if (msg.notice.kind === 'resumed')
        return {
          ...s,
          lastNotice: msg,
          storagePaused: false,
          soloPaused: false,
          stillThere: false,
        };
      if (msg.notice.kind === 'soloPause') return { ...s, lastNotice: msg, soloPaused: true };
      if (msg.notice.kind === 'stillThere') return { ...s, lastNotice: msg, stillThere: true };
      if (msg.notice.kind === 'calledIn') return { ...s, lastNotice: msg, calledIn: true };
      if (msg.notice.kind === 'botPlayed') return { ...s, lastNotice: msg, botPlayed: msg };
      // The count is gone with the failed vote; a new one arrives with the next press.
      if (msg.notice.kind === 'rematchFailed')
        return { ...s, lastNotice: msg, rematch: null, rematchFailed: msg };
      return { ...s, lastNotice: msg };
    case 'accepted':
      // An accepted action answers «Продовжити?» too (#68).
      return s.stillThere ? { ...s, stillThere: false } : s;
    case 'events': {
      // Events feed the animation queue (#50); acceptance matters to the action sender (#51+).
      const me = (s.welcome?.seat ?? null) as Seat | null;
      const closedOffers = noteClosed(s.closedOffers, s.state, me, msg.events, s.welcome?.config);
      const tradeWaits = noteWaits(s.tradeWaits, s.state, me, msg.events, msg.seq);
      const sentOffers = noteSent(s.sentOffers, me, msg.events, msg.seq);
      return closedOffers === s.closedOffers &&
        tradeWaits === s.tradeWaits &&
        sentOffers === s.sentOffers
        ? s
        : { ...s, closedOffers, tradeWaits, sentOffers };
    }
    case 'rematchGuests':
      return { ...s, rematchGuests: msg.nicks };
    case 'rematch':
      return { ...s, rematch: msg };
    case 'playOnOffer':
      // Sent again on a rejoin: the same offer, still open.
      return { ...s, playOn: msg };
    case 'rematchRoom':
      // The app follows it into the new room (#93); this room's view does not change.
      return s;
    case 'reaction':
      // Issue 101: the player panel shows each as a bubble for 2.5 s; keep only the last few.
      return { ...s, reactions: [...s.reactions.slice(-(MAX_REACTIONS - 1)), msg] };
    case 'players':
      // Issue 110 decision 9: the player card and results read it.
      return { ...s, players: msg.seats };
    case 'seatSlots':
      return { ...s, seatSlots: msg.seats };
    case 'paying':
      // Issue 237: «в оплаті» on the member's seat in the waiting room.
      return { ...s, paying: { slots: msg.slots, startInMs: msg.startInMs } };
    case 'roomSkin':
      // Issues 117/119: the host's board skin; the board draws its pack where the client has one (skin/roomSkin.ts).
      return { ...s, roomSkin: msg.skin };
    case 'league':
      // Issue 115 decision 7: the results screen reads it (issue 116).
      return { ...s, leaguePoints: msg.points, leagueSkip: null };
    case 'matchRewards':
      return { ...s, matchRewards: msg, xpZero: null };
    case 'fieldRewards':
      return { ...s, fieldRewards: msg.unlocked };
    case 'xpZero':
      return { ...s, xpZero: msg.why };
    case 'leagueSkip':
      // З7: the results say why the match did not count for the league.
      return { ...s, leagueSkip: msg.why };
    case 'slow':
      return { ...s, slowSeats: msg.seats };
    case 'roleGain':
      // D9: the results line «Роль: +N».
      return { ...s, roleGain: msg.amount };
    case 'lobbyAppearance':
      return { ...s, lobbyAppearance: msg.members };
    case 'lobbyNicks':
      return { ...s, lobbyNicks: msg.members };
    case 'selfAlias':
      return { ...s, selfAlias: msg.nick };
    case 'lobbyBotLevel':
      return { ...s, lobbyBotLevel: msg.level };
    case 'lobbyBotExpert':
      return { ...s, lobbyBotLevel: 'expert' };
    case 'botStyles':
      return { ...s, botStyles: msg.seats };
    case 'appearance':
      return { ...s, appearance: msg.seats };
    case 'watching':
      return { ...s, watching: { allowed: msg.allowed, count: msg.count, mine: msg.mine } };
    case 'watchSeats':
      return { ...s, watchSeats: msg.seats };
  }
}

/** The player answered «Продовжити?» (#68): the card goes; a solo pause holds until the room's `resumed`. */
export function answeredStillThere(s: RoomSession): RoomSession {
  return s.stillThere ? { ...s, stillThere: false } : s;
}

/** «Грати далі» on the C14 card (D243): the card goes; the substitute bot already holds the other seat. */
export function dismissedPlayOn(s: RoomSession): RoomSession {
  return s.playOn === null ? s : { ...s, playOn: null };
}

export type SessionPhase = 'connecting' | 'lobby' | 'match';

export function phaseOf(s: RoomSession): SessionPhase {
  if (s.welcome !== null) return 'match';
  if (s.lobby !== null) return 'lobby';
  return 'connecting';
}

/** One row of the waiting room: a member's slot, or a free seat a bot will take (spec §12). */
export interface SeatRow {
  readonly index: number;
  readonly member: Msg<'lobby'>['members'][number] | null;
  readonly isHost: boolean;
  readonly isYou: boolean;
}

export function seatRows(lobby: Msg<'lobby'>): SeatRow[] {
  const members = [...lobby.members].sort((a, b) => a.slot - b.slot);
  const rows: SeatRow[] = [];
  for (let i = 0; i < lobby.seats; i++) {
    const member = members[i] ?? null;
    rows.push({
      index: i,
      member,
      isHost: member !== null && member.slot === lobby.host,
      isYou: member !== null && member.slot === lobby.you,
    });
  }
  return rows;
}
