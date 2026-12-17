/**
 * Behaviour shared by the bot levels: valuation, buying, bidding, paying debts and card choices. Each function
 * picks from `input.legal` or checks `input.isLegal`, so it never returns an intent the engine would reject.
 */
import type { CellIndex, Money, SeatId } from '@rollisle/engine';
import {
  bpCeil,
  bpFloor,
  cellValue,
  cash,
  countInGroup,
  groupCells,
  groupOf,
  infraCount,
  nominal,
  owned,
  ownerOf,
  roleDef,
  scaleByRound,
} from './board.ts';
import type { BotInput, ClientIntent } from './types.ts';

type Of<T extends ClientIntent['type']> = Extract<ClientIntent, { type: T }>;

export function option<T extends ClientIntent['type']>(input: BotInput, type: T): Of<T> | null {
  return (input.legal.find((i) => i.type === type) as Of<T> | undefined) ?? null;
}

export function fallback(input: BotInput): ClientIntent {
  const first = input.legal[0];
  if (first === undefined) throw new Error(`no legal option for seat ${input.seat}`);
  return first;
}

export function me(input: BotInput): BotInput['view']['seats'][number] {
  const p = input.view.seats[input.seat];
  if (p === undefined) throw new Error(`no seat ${input.seat}`);
  return p;
}

/**
 * What a cell is worth to `seat`, group-aware (spec §12 «Середній бот»): the second piece of a group ×1.3, the
 * piece that completes it ×2, a piece that blocks someone's group ×1.6; infrastructure grows with the set the
 * buyer already holds, ×1.15 for the logist (D4).
 */
export function valueFor(input: BotInput, seat: SeatId, c: CellIndex): Money {
  const { view, config } = input;
  const base = nominal(config, c);
  const g = groupOf(config, c);
  if (g === null) {
    let bp = 10000 + 2500 * infraCount(view, config, seat);
    if (view.seats[seat]?.role === 'logist') bp = bpFloor(bp, 11500);
    return bpFloor(base, bp);
  }
  const others = new Map<SeatId, number>();
  let mine = 0;
  for (const x of groupCells(config, g)) {
    if (x === c) continue;
    const o = ownerOf(view, x);
    if (o === seat) mine += 1;
    else if (o !== null) others.set(o, (others.get(o) ?? 0) + 1);
  }
  let bp = 10000;
  if (others.size === 0 && mine === 2) bp = 20000;
  else if (others.size === 0 && mine === 1) bp = 13000;
  for (const k of others.values()) if (k === 2) bp = bpFloor(bp, 16000);
  return bpFloor(base, bp);
}

/** Buy at nominal when the reserve stays, or when the cell is worth twice its price to us (completes a group). */
export function buyOrDecline(input: BotInput, reserve: Money): ClientIntent {
  const buy = option(input, 'BUY');
  const c = me(input).position;
  const price = nominal(input.config, c);
  const left = me(input).cash - price;
  if (buy !== null && (left >= reserve || valueFor(input, input.seat, c) >= 2 * price)) return buy;
  return option(input, 'DECLINE_BUY') ?? fallback(input);
}

/** Raises by the minimum step while the bid stays within `cap` and keeps `reserve` in cash. */
export function bidUpTo(input: BotInput, cap: Money, reserve: Money): ClientIntent {
  const bid = option(input, 'BID');
  if (bid !== null && bid.amount <= cap && me(input).cash - bid.amount >= reserve) return bid;
  return option(input, 'AUCTION_PASS') ?? fallback(input);
}

/** Top auction as the seat sees it. */
export function auction(
  input: BotInput,
): Extract<BotInput['view']['interrupts'][number], { kind: 'auction' }> | null {
  const top = input.view.interrupts[input.view.interrupts.length - 1];
  return top?.kind === 'auction' ? top : null;
}

/**
 * Debt (§4.8): pay when the cash covers it; declare bankruptcy when even a full sale cannot; otherwise raise cash
 * by mortgaging single pieces (not part of an own full group) from the cheapest, then selling upgrades from the
 * cheapest group, then mortgaging the rest.
 */
export function payDebt(input: BotInput): ClientIntent {
  const pay = option(input, 'DEBT_PAY') ?? option(input, 'DECLARE_BANKRUPTCY');
  if (pay !== null) return pay;
  const { view, config } = input;
  const mine = owned(view, config, input.seat);
  const inFullGroup = (c: CellIndex): boolean => {
    const g = groupOf(config, c);
    return g !== null && countInGroup(view, config, g, input.seat) === groupCells(config, g).length;
  };
  const byNominal = (a: CellIndex, b: CellIndex): number =>
    nominal(config, a) - nominal(config, b) || a - b;
  const legalCell = (type: 'MORTGAGE' | 'SELL_UPGRADE', c: CellIndex): ClientIntent | null =>
    input.legal.find((i) => i.type === type && i.cell === c) ?? null;
  const steps: ClientIntent[] = [];
  for (const c of [...mine].filter((c) => !inFullGroup(c)).sort(byNominal)) {
    const m = legalCell('MORTGAGE', c);
    if (m !== null) steps.push(m);
  }
  const upgraded = mine
    .filter((c) => (view.cells[c]?.level ?? 0) > 0)
    .sort((a, b) => byNominal(a, b) || (view.cells[b]?.level ?? 0) - (view.cells[a]?.level ?? 0));
  for (const c of upgraded) {
    const s = legalCell('SELL_UPGRADE', c);
    if (s !== null) steps.push(s);
  }
  for (const c of [...mine].sort(byNominal)) {
    const m = legalCell('MORTGAGE', c);
    if (m !== null) steps.push(m);
  }
  return steps[0] ?? fallback(input);
}

/**
 * Card options (D52): money over another draw; pay #5 when `reserve` stays, else skip the turn; no «Торги»; to
 * «Старт» only when the pass bonus beats the money; money over a jail pass.
 */
export function chooseCard(input: BotInput, reserve: Money): ClientIntent {
  const cc = input.view.cardChoice;
  const card = cc === null ? undefined : input.config.deck.find((c) => c.id === cc.cardId);
  if (card === undefined || card.effect.type !== 'choice') return fallback(input);
  const opts = card.effect.options;
  const p = me(input);
  const score = (k: 0 | 1): number => {
    const o = opts[k];
    switch (o.type) {
      case 'bankPays':
        return o.scaleByRound ? scaleByRound(input.view, o.amount) : o.amount;
      case 'payBank': {
        const due = o.scaleByRound ? scaleByRound(input.view, o.amount) : o.amount;
        return p.cash - due >= reserve ? -due : -1_000_000;
      }
      case 'skipNextTurn':
        return -reserve;
      case 'moveTo': {
        const extra = p.role === 'traveler' ? roleDef(input.config, 'traveler').passStartExtra : 0;
        return o.cell === 0 && o.passStartBonus ? input.config.passStartBonus + extra : 0;
      }
      case 'jailPass':
        return input.config.jailFine;
      case 'drawAnother':
      case 'auctionOwnWithBonus':
        return -1;
      default:
        return 0;
    }
  };
  const ranked: (0 | 1)[] = score(0) >= score(1) ? [0, 1] : [1, 0];
  for (const k of ranked) {
    const pick = input.legal.find((i) => i.type === 'CARD_CHOOSE' && i.option === k);
    if (pick !== undefined) return pick;
  }
  return fallback(input);
}

/**
 * Money value of a trade bundle at nominal: cash, cell values (nominal minus the redeem cost when mortgaged), a jail
 * pass at the fine. `received`: the receiver of a mortgaged cell also pays the 10% fee (D50, D232).
 */
export function bundleNominal(
  input: BotInput,
  b: { readonly cash: Money; readonly cells: readonly CellIndex[]; readonly jailPass: 0 | 1 },
  received: boolean,
): Money {
  const { view, config } = input;
  let v = b.cash + b.jailPass * config.jailFine;
  for (const c of b.cells) {
    v += cellValue(view, config, c);
    if (received && view.cells[c]?.mortgage)
      v -= bpCeil(nominal(config, c), config.mortgagedTakeFeeBp);
  }
  return v;
}

export function cashOf(input: BotInput, seat: SeatId): Money {
  return cash(input.view, seat);
}
