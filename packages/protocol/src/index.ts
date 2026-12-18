export const PACKAGE_NAME = '@rollisle/protocol';

export { MAX_FRAME_BYTES, PROTOCOL_VERSION } from './version.ts';
export {
  BOARD_SIZE,
  ClientActionId,
  DECK_SIZE,
  MAX_ID_LENGTH,
  MAX_TRADE_CELLS_PER_SIDE,
} from './primitives.ts';
export { CardEffect, GlobalModifier, RoomSettings, RulesetConfig } from './config.ts';
export {
  ACTION_MESSAGE,
  ActionEnvelope,
  ClientIntent,
  INVITE_ID_LENGTH,
  InviteId,
  JoinOptions,
  REMATCH_MESSAGE,
  RematchCommand,
  SEAT_MESSAGE,
  SeatCommand,
  TradeBundle,
} from './client.ts';
export { ProjectedEvent } from './events.ts';
export {
  ClientEvent,
  COUNTER_NAMES,
  CounterBody,
  CounterName,
  EVENT_NAMES,
  EVENT_PROPS,
  EventBatch,
  MAX_EVENT_AGE_MS,
  MAX_EVENTS_PER_BATCH,
  PLATFORMS,
  Platform,
  SERVER_EVENTS,
  type EventName,
  type EventProps,
} from './analytics.ts';
export {
  EMOJI_IDS,
  QUICK_PHRASE_IDS,
  REACT_MESSAGE,
  REACTION_INTERVAL_MS,
  ReactCommand,
  ReactionId,
} from './reactions.ts';
export {
  CreateMatchOptions,
  HOST_MESSAGE,
  HostCommand,
  JoinByCodeOptions,
  KICKED_CLOSE_CODE,
  MOVED_CLOSE_CODE,
  PAYING_RELEASED_CLOSE_CODE,
  LIMIT_STEP_MIN,
  LobbySlot,
  MAX_LIMIT_MIN,
  MAX_RESERVE_SEC,
  MAX_SPECTATORS,
  MAX_STEP_SEC,
  MAX_ROOM_SEATS,
  MIN_LIMIT_MIN,
  MIN_ROOM_SEATS,
  MIN_STEP_SEC,
  defaultLimitMin,
  REPLACED_CLOSE_CODE,
  SERVER_MOVING_CLOSE_CODE,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ROOM_EXPIRED_CLOSE_CODE,
  RoomCode,
  RoomSettingsInput,
  RoomSkinId,
  SkinTrialToken,
  SpectateOptions,
} from './room.ts';
export { MAX_INTERRUPTS, MAX_VISIBLE_TRADES, ProjectedState } from './state.ts';
export {
  MAX_EVENTS_PER_MESSAGE,
  PROTOCOL_REJECT_CODES,
  RejectionCode,
  SEAT_CONTROLS,
  MAX_PLAYER_NICK,
  ServerBuild,
  ServerMessage,
  TIMEOUT_NOTICE_SCOPES,
  WireEvent,
  WireValue,
  type ProtocolRejectCode,
  type SeatControl,
  type TimeoutNoticeScope,
} from './server.ts';
export {
  HINT_BUDGET_MS,
  HintMessage,
  LEDGER_CONCEPTS,
  LedgerConcept,
  OfferButton,
  ON_CARD_CONCEPTS,
} from './ledger.ts';
export {
  afterShown,
  hintsFor,
  isLineHint,
  LEARNED_AFTER_SHOWS,
  learnedBy,
  LINE_PRIORITY,
  type HintInput,
  type Ledger,
  type LedgerEntry,
} from './hints.ts';
