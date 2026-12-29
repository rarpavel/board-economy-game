/**
 * What a bot would accept for one of its properties (#96 decision 4, D245): the L04 «Запропонувати» button. The
 * answers come from the bots' own acceptance rules with the frozen config (#98), so the button offers what the bot
 * really takes. The easy bot's 55% «sells to a newcomer at all» draw (D133) is its private memory and is not
 * known here: the quote is the price it asks when it does sell.
 */
import type {
  CellIndex,
  Money,
  ProjectedState,
  RulesetConfig,
  SeatId,
  TradeOffer,
} from '@rollisle/engine';
import { cellValue, groupCells, groupOf } from './board.ts';
import { BOTS_CONFIG } from './config.ts';
import { easyAccepts } from './easy.ts';
import { expertAccepts } from './expert.ts';
import { tradeIsProfitable } from './medium.ts';
import type { BotInput, BotLevel, BotStyle, Table } from './types.ts';

export interface QuoteInput {
  /** The bot's own projection. */
  readonly view: ProjectedState;
  readonly config: RulesetConfig;
  readonly bot: SeatId;
  readonly level: BotLevel;
  /** The expert bot's character; `builder` when left out. */
  readonly style?: BotStyle;
  readonly table: Table;
}

const QUOTE_OFFER_ID = -1;

/**
 * The least cash the bot accepts from `buyer` for `cell`, never above the engine's fairness ceiling (the bot must
 * receive at most what 67% of it gives back allows, К2); null = it does not sell that cell for cash to `buyer`.
 */
export function cashQuote(q: QuoteInput, buyer: SeatId, cell: CellIndex): Money | null {
  const ceiling = fairCeiling(q, cell);
  const takes = (cash: Money): boolean => accepts(q, offer(q, buyer, cell, cash, null));
  if (ceiling <= 0 || !takes(ceiling)) return null;
  // Acceptance only grows with the cash offered: the least accepted amount by bisection.
  let lo = 0;
  let hi = ceiling;
  while (hi - lo > 1) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (takes(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * «Обмін» (D245): the buyer's cheapest property without levels in its group that the bot accepts for `cell`, object
 * for object and within the engine's 67% rule; null = none.
 */
export function swapQuote(q: QuoteInput, buyer: SeatId, cell: CellIndex): CellIndex | null {
  const { view, config } = q;
  const want = cellValue(view, config, cell);
  const candidates = view.cells
    .filter((x) => x.owner === buyer && x.index !== cell && tradable(q, x.index))
    .map((x) => x.index)
    .sort((a, b) => cellValue(view, config, a) - cellValue(view, config, b) || a - b);
  const min = config.trade.minReceiveBp;
  for (const give of candidates) {
    const v = cellValue(view, config, give);
    if (v <= 0 || 10_000 * v < min * want || 10_000 * want < min * v) continue;
    if (accepts(q, offer(q, buyer, cell, 0, give))) return give;
  }
  return null;
}

/** The most cash for `cell` the engine lets one side pay: the other side must get ≥ 67% of what it gives (К2). */
function fairCeiling(q: QuoteInput, cell: CellIndex): Money {
  const v = cellValue(q.view, q.config, cell);
  return Math.floor((v * 10_000) / q.config.trade.minReceiveBp);
}

/** No levels in the cell's group: the engine refuses to trade it otherwise (TRADE_GROUP_UPGRADED). */
function tradable(q: QuoteInput, c: CellIndex): boolean {
  const g = groupOf(q.config, c);
  const cells = g === null ? [c] : groupCells(q.config, g);
  return cells.every((x) => (q.view.cells[x]?.level ?? 0) === 0);
}

function offer(
  q: QuoteInput,
  buyer: SeatId,
  cell: CellIndex,
  cash: Money,
  give: CellIndex | null,
): TradeOffer {
  return {
    id: QUOTE_OFFER_ID,
    version: 1,
    openedBeforeLimit: true,
    from: buyer,
    to: q.bot,
    give: { cash, cells: give === null ? [] : [give], jailPass: 0 },
    get: { cash: 0, cells: [cell], jailPass: 0 },
    createdSeq: 0,
    ttlMs: 0,
    pausedWhileBlocked: false,
  };
}

function accepts(q: QuoteInput, o: TradeOffer): boolean {
  const input: BotInput = {
    view: { ...q.view, trades: { ...q.view.trades, [o.id]: o } },
    config: q.config,
    seat: q.bot,
    decision: { kind: 'tradeReply', offerId: o.id },
    legal: [],
    isLegal: () => false,
    table: q.table,
    // The acceptance rules draw nothing; a draw here would be a bug, not a choice.
    rng: {
      int: () => {
        throw new Error('quote: acceptance must not draw');
      },
    },
  };
  if (q.level === 'easy') return easyAccepts(input, o, BOTS_CONFIG.easy);
  if (q.level === 'expert')
    return expertAccepts(input, o.id, BOTS_CONFIG.expert[q.style ?? 'builder']);
  return tradeIsProfitable(input, o.id, BOTS_CONFIG[q.level]);
}
