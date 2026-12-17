/**
 * Room side of the bot API: who must act now, which basic options a seat has, and how a client intent becomes a
 * journaled engine action. These functions read the full state (the room has it); a bot only gets their results.
 * Legality is the engine's: an intent is legal when `reduce` accepts it (engine-draft §0), so no rule is copied.
 */
import { reduce } from '@rollisle/engine';
import type {
  Action,
  CellIndex,
  Die,
  MatchState,
  PlayerAction,
  RulesetConfig,
  SeatId,
  Spare,
} from '@rollisle/engine';
import type { ClientIntent, Decision } from './types.ts';

/** Room randomness glued to an intent (D108, D230): dice, spare and the BUILD_BASKET action id. */
export interface Chance {
  readonly dice: readonly [Die, Die];
  readonly spare: Spare;
  readonly actionId: string;
}

export interface Pending {
  readonly seat: SeatId;
  readonly decision: Decision;
}

/** A fixed chance for legality probes: legality never depends on the dice or the order of the reshuffle. */
export function probeChance(config: RulesetConfig): Chance {
  return {
    dice: [1, 2],
    spare: { dice: [1, 1, 1], deckOrder: config.deck.map((c) => c.id) },
    actionId: '00000000-0000-4000-8000-000000000000',
  };
}

/** Client intent + seat + room fields = the engine action the journal stores. */
export function toAction(
  intent: ClientIntent,
  by: SeatId,
  seq: number,
  chance: Chance,
): PlayerAction {
  switch (intent.type) {
    case 'ROLL':
      return { ...intent, seq, by, dice: chance.dice, spare: chance.spare };
    case 'CARD_CHOOSE': {
      const { cell, ...rest } = intent;
      return cell === undefined
        ? { ...rest, seq, by, spare: chance.spare }
        : { ...rest, cell, seq, by, spare: chance.spare };
    }
    case 'DEBT_PAY':
      return { ...intent, seq, by, spare: chance.spare };
    case 'BUILD_BASKET':
      return { ...intent, seq, by, clientActionId: chance.actionId };
    default:
      return { ...intent, seq, by };
  }
}

export function isLegal(state: MatchState, by: SeatId, intent: ClientIntent): boolean {
  const a: Action = toAction(intent, by, state.seq + 1, probeChance(state.config));
  return reduce(state, a).ok;
}

function active(state: MatchState, seat: SeatId): boolean {
  return state.seats[seat]?.status === 'active';
}

/**
 * Seats the room waits for, in the order it asks them: trade replies first (an offer to a bot is answered at
 * once), then the top interrupt, the card choice, the turn. Empty when only the room can move the match on
 * (role resolve, mini-deck reveal, an auction nobody can still bid in, the end).
 */
export function pendingDecisions(state: MatchState): Pending[] {
  if (state.status === 'finished') return [];
  if (state.status === 'rolePick') {
    const rp = state.rolePick;
    if (rp === null) return [];
    const out: Pending[] = [];
    for (const p of state.seats) {
      const offered = rp.offers[p.seat] !== undefined;
      const picked = rp.picks[p.seat];
      if (offered && (picked === undefined || picked === null)) {
        out.push({ seat: p.seat, decision: { kind: 'rolePick' } });
      }
    }
    return out;
  }
  if (state.roundStart) return [];
  const out: Pending[] = [];
  for (const o of Object.values(state.trades)) {
    if (active(state, o.to))
      out.push({ seat: o.to, decision: { kind: 'tradeReply', offerId: o.id } });
  }
  const top = state.interrupts[state.interrupts.length - 1];
  if (top !== undefined) {
    if (top.kind === 'auction') {
      const hs = top.high?.seat ?? null;
      for (const j of top.eligible) {
        if (j !== hs && !top.passed.includes(j) && active(state, j)) {
          out.push({ seat: j, decision: { kind: 'auction' } });
        }
      }
    } else if (top.kind === 'debt' && active(state, top.debtor)) {
      out.push({ seat: top.debtor, decision: { kind: 'debt' } });
    }
    return out;
  }
  if (state.cardChoice !== null) {
    if (active(state, state.cardChoice.seat)) {
      out.push({ seat: state.cardChoice.seat, decision: { kind: 'cardChoice' } });
    }
    return out;
  }
  const t = state.turn;
  if (t !== null && t.phase !== 'ended' && active(state, t.seat)) {
    out.push({ seat: t.seat, decision: { kind: 'turn', phase: t.phase } });
  }
  return out;
}

/**
 * Minimum raise in the top auction (§4.4, D235), or null when there is no auction. Mirrors the engine's step only to
 * build the candidate; `legalOptions` still checks it with `reduce`, and legal.test.ts pins the numbers.
 */
export function minBid(state: MatchState): { amount: number; expectedHigh: number | null } | null {
  const au = state.interrupts[state.interrupts.length - 1];
  if (au === undefined || au.kind !== 'auction') return null;
  const step = Math.ceil((au.nominal * (state.config.auction.stepsBp[0] ?? 0)) / 10000);
  const h = au.high;
  let lo = h !== null ? h.bid + step : au.minBid;
  if (au.maxBid !== null && lo > au.maxBid && (h === null || h.bid < au.maxBid)) lo = au.maxBid;
  return { amount: lo, expectedHigh: h === null ? null : h.bid };
}

function ownCells(state: MatchState, seat: SeatId): CellIndex[] {
  return state.cells.filter((x) => x.owner === seat).map((x) => x.index);
}

/** Candidate basic options of a decision; the safe default first. */
function candidates(state: MatchState, seat: SeatId, d: Decision): ClientIntent[] {
  switch (d.kind) {
    case 'rolePick': {
      const offer = state.rolePick?.offers[seat];
      return offer === undefined ? [] : offer.map((role) => ({ type: 'PICK_ROLE', role }));
    }
    case 'turn':
      if (d.phase === 'awaitBuy') return [{ type: 'DECLINE_BUY' }, { type: 'BUY' }];
      if (d.phase === 'postRoll') return [{ type: 'END_TURN' }, { type: 'ROLL' }];
      return [{ type: 'ROLL' }, { type: 'JAIL_USE_PASS' }, { type: 'JAIL_PAY' }];
    case 'auction': {
      const b = minBid(state);
      const out: ClientIntent[] = [{ type: 'AUCTION_PASS' }];
      if (b !== null) out.push({ type: 'BID', amount: b.amount, expectedHigh: b.expectedHigh });
      return out;
    }
    case 'debt': {
      const out: ClientIntent[] = [{ type: 'DEBT_PAY' }, { type: 'DECLARE_BANKRUPTCY' }];
      for (const c of ownCells(state, seat)) {
        out.push({ type: 'MORTGAGE', cell: c }, { type: 'SELL_UPGRADE', cell: c });
      }
      return out;
    }
    case 'cardChoice': {
      const cc = state.cardChoice;
      if (cc === null) return [];
      const card = state.config.deck.find((c) => c.id === cc.cardId);
      if (card?.effect.type !== 'choice') return [];
      const { options, timeoutPick } = card.effect;
      const out: ClientIntent[] = [];
      for (const option of [timeoutPick, (1 - timeoutPick) as 0 | 1]) {
        // «Торги на площі» (#7) names the cell to sell (D101).
        if (options[option].type === 'auctionOwnWithBonus') {
          for (const c of ownCells(state, seat)) out.push({ type: 'CARD_CHOOSE', option, cell: c });
        } else out.push({ type: 'CARD_CHOOSE', option });
      }
      return out;
    }
    case 'tradeReply': {
      const o = state.trades[d.offerId];
      if (o === undefined) return [];
      return [
        { type: 'TRADE_REJECT', offerId: o.id },
        { type: 'TRADE_ACCEPT', offerId: o.id, expectedVersion: o.version },
      ];
    }
  }
}

/** The decision's basic options that the engine accepts now (never empty for a pending decision). */
export function legalOptions(state: MatchState, seat: SeatId, d: Decision): ClientIntent[] {
  return candidates(state, seat, d).filter((i) => isLegal(state, seat, i));
}
