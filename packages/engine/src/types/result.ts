/** Reducer result and reject codes (engine-draft v9 §0, §3.1). */
import type { Action } from './actions.ts';
import type { MatchState } from './state.ts';

/** §3.1, including the v9 codes BID_ABOVE_CAP, TRADE_LAST_ROUND, TRADE_REVERSE_BLOCKED (D261). */
export const REJECT_CODES = [
  'NOT_YOUR_TURN',
  'WRONG_PHASE',
  'BLOCKED_BY_INTERRUPT',
  'INSUFFICIENT_CASH',
  'NOT_OWNER',
  'GROUP_INCOMPLETE',
  'GROUP_HAS_MORTGAGE',
  'MAX_LEVEL',
  'LEVEL_COOLDOWN',
  'HAS_UPGRADES',
  'NOT_MORTGAGED',
  'ALREADY_MORTGAGED',
  'BID_TOO_LOW',
  'STALE_HIGH',
  'ALREADY_HIGH_BIDDER',
  'PASSED',
  'NOT_ELIGIBLE',
  'BID_ABOVE_CAP',
  'TRADE_LAST_ROUND',
  'TRADE_REVERSE_BLOCKED',
  'TRADE_LIMIT',
  'TRADE_COOLDOWN',
  'TRADE_STALE',
  'TRADE_UNFAIR',
  'TRADE_ITEM_UNAVAILABLE',
  'TRADE_GROUP_UPGRADED',
  'JAIL_PASS_LIMIT',
  'DEBT_NOT_COVERED',
  'BANKRUPTCY_NOT_ALLOWED',
  'DEBT_ACTION_NOT_ALLOWED',
  'DEBTOR_CASH_DECREASE',
  'CASH_RESERVE_10PCT',
  'OFFER_CHANGED',
  'CHOICE_DISABLED',
  'ROLE_TAKEN',
  'ROLE_NOT_OFFERED',
  'MATCH_FINISHED',
] as const;

export type RejectCode = (typeof REJECT_CODES)[number];

/**
 * Domain events go to the journal, animations and the match log. The engine modules that emit them define the
 * concrete kinds; until then an event is a typed tag with a plain payload.
 */
export interface DomainEvent {
  readonly type: string;
  readonly payload?: Readonly<Record<string, unknown>>;
}

/** A rejection never changes the state (§0). */
export type Result =
  | { readonly ok: true; readonly state: MatchState; readonly events: readonly DomainEvent[] }
  | { readonly ok: false; readonly error: RejectCode };

/** The engine entry point: pure, synchronous, never throws out (AGENTS.md). */
export type Reducer = (state: MatchState, action: Action) => Result;
