import { auctionPass, bid, sysAuctionClose } from './rules/auction.ts';
import { buildBasket, build, mortgage, redeem, sellUpgradeAction } from './rules/build.ts';
import { cardChoose } from './rules/cards.ts';
import { Rejection, traceAction, type Ctx, type DraftState } from './rules/core.ts';
import { debtPay, declareBankruptcy } from './rules/debt.ts';
import { emergencyTime, noHumans, timeLimitReached } from './rules/finish.ts';
import { forfeit } from './rules/forfeit.ts';
import { globalDraw } from './rules/globals.ts';
import { jailPay, jailUsePass } from './rules/jail.ts';
import { buy, declineBuy } from './rules/property.ts';
import { pickRole, resolveRoles, roleOffers, startMatch } from './rules/start.ts';
import { sysTimeout } from './rules/timeout.ts';
import {
  bumpOfferVersions,
  tradeAccept,
  tradeCancel,
  tradeCounter,
  tradeExpire,
  tradeOffer,
  tradeReject,
} from './rules/trades.ts';
import { endTurnAction, rollAction } from './rules/turn.ts';
import type { Action, Spare } from './types/actions.ts';
import type { Reducer, RejectCode, Result } from './types/result.ts';
import type { MatchState } from './types/state.ts';

/** Constructors for results; a rejection carries no state, so the caller keeps the old one (§0). */
export function reject(error: RejectCode): Result {
  return { ok: false, error };
}

type Handler<T extends Action['type']> = (ctx: Ctx, a: Extract<Action, { type: T }>) => void;
type Handlers = { [T in Exclude<Action['type'], 'SYS_START'>]: Handler<T> | null };

/**
 * One handler per action type (engine-draft v9 §3). SYS_SHUFFLE and SYS_DICE are listed in §3 but the room glues
 * dice and reshuffles into ROLL, CARD_CHOOSE, SYS_TIMEOUT and SYS_GLOBAL_DRAW, so they are not accepted.
 */
const HANDLERS: Handlers = {
  SYS_ROLE_OFFERS: roleOffers,
  PICK_ROLE: pickRole,
  SYS_ROLE_RESOLVE: resolveRoles,
  ROLL: rollAction,
  END_TURN: endTurnAction,
  JAIL_PAY: jailPay,
  JAIL_USE_PASS: jailUsePass,
  BUY: buy,
  DECLINE_BUY: declineBuy,
  BID: bid,
  AUCTION_PASS: auctionPass,
  SYS_AUCTION_CLOSE: sysAuctionClose,
  BUILD: build,
  BUILD_BASKET: buildBasket,
  SELL_UPGRADE: sellUpgradeAction,
  MORTGAGE: mortgage,
  REDEEM: redeem,
  CARD_CHOOSE: cardChoose,
  SYS_GLOBAL_DRAW: globalDraw,
  TRADE_OFFER: tradeOffer,
  TRADE_COUNTER: tradeCounter,
  TRADE_ACCEPT: tradeAccept,
  TRADE_REJECT: tradeReject,
  TRADE_CANCEL: tradeCancel,
  SYS_TRADE_EXPIRE: tradeExpire,
  DEBT_PAY: debtPay,
  DECLARE_BANKRUPTCY: declareBankruptcy,
  FORFEIT: forfeit,
  SYS_TIMEOUT: sysTimeout,
  SYS_TIME_LIMIT_REACHED: timeLimitReached,
  SYS_EMERGENCY_TIME: emergencyTime,
  SYS_NO_HUMANS: noHumans,
  SYS_SHUFFLE: null,
  SYS_DICE: null,
};

/** A writable copy of everything but the frozen config. */
function draftOf(state: MatchState): DraftState {
  const { config, ...rest } = state;
  return { ...(copyJson(rest) as Omit<DraftState, 'config'>), config };
}

/**
 * What `JSON.parse(JSON.stringify(value))` gives for a state, and only for one (plain objects, arrays without
 * undefined, integers, strings, booleans, null), about three times faster: it runs on every action, also on the ones only tried out (#127).
 */
export function copyJson(value: unknown): unknown {
  // JSON has no negative zero.
  if (typeof value === 'number') return value + 0;
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map(copyJson);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = copyJson(v);
  return out;
}

function spareOf(a: Action): Spare | null {
  return 'spare' in a && a.spare !== undefined ? a.spare : null;
}

function run(state: MatchState, action: Action, ledger: { paidOut: number } | null): Result {
  try {
    if (action.type === 'SYS_START') {
      if (state !== null && state !== undefined) return reject('WRONG_PHASE');
      return { ok: true, state: startMatch(action), events: [] };
    }
    // No match yet (anything but a started state): only SYS_START is accepted.
    if (typeof state !== 'object' || state === null || !('status' in state)) {
      return reject('WRONG_PHASE');
    }
    if (state.status === 'finished') return reject('MATCH_FINISHED');
    // Unknown types are filtered by the protocol's Zod schemas; the reducer still rejects them (never throws).
    const handler = HANDLERS[action.type] as Handler<typeof action.type> | null | undefined;
    if (handler === null || handler === undefined) return reject('WRONG_PHASE');
    const ctx: Ctx = { s: draftOf(state), spare: spareOf(action), spareDie: 0 };
    const trace = traceAction(ctx.s);
    handler(ctx, action);
    bumpOfferVersions(state, ctx.s);
    ctx.s.seq = action.seq;
    if (ledger !== null) ledger.paidOut = trace.paidOut;
    return { ok: true, state: ctx.s as unknown as MatchState, events: trace.events };
  } catch (e) {
    if (e instanceof Rejection) return reject(e.code);
    throw e;
  }
}

/**
 * The reducer (engine-draft v9 §0): pure, synchronous; a rejection leaves the state untouched. `state` is ignored
 * for SYS_START, which creates the match; before it any other action is rejected.
 */
export const reduce: Reducer = (state, action) => run(state, action, null);

/**
 * `reduce` plus the net amount the bank paid out during the action (money invariant 1, engine-draft §6). For tests
 * and the fuzz harness; SYS_START reports the start objects as 0 (they are paid from the start cash).
 */
export function reduceTraced(
  state: MatchState,
  action: Action,
): { result: Result; bankPaidOut: number } {
  const ledger = { paidOut: 0 };
  const result = run(state, action, ledger);
  return { result, bankPaidOut: ledger.paidOut };
}
