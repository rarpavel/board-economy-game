/**
 * The L04 «Запропонувати» button (#96 decision 4, D245): a person is offered the nominal; a bot the least its own
 * rules accept (cash, else object for object); nothing when the bot accepts neither.
 */
import { cashQuote, swapQuote, type BotLevel, type BotStyle, type Table } from '@rollisle/bots';
import { project, type CellIndex, type MatchState, type SeatId } from '@rollisle/engine';
import type { OfferButton } from '@rollisle/protocol';

/** `bot` = the target's bot level and table when a bot plays that seat; null for a person. */
export function offerButton(
  state: MatchState,
  buyer: SeatId,
  target: SeatId,
  cell: CellIndex,
  bot: {
    readonly level: BotLevel;
    readonly style?: BotStyle | undefined;
    readonly table: Table;
  } | null,
): OfferButton | null {
  if (bot === null) {
    const amount = nominal(state, cell);
    return amount > 0 && amount <= (state.seats[buyer]?.cash ?? 0)
      ? { kind: 'cash', target, cell, amount }
      : null;
  }
  const q = {
    view: project(state, { kind: 'seat', seat: target }),
    config: state.config,
    bot: target,
    level: bot.level,
    ...(bot.style === undefined ? {} : { style: bot.style }),
    table: bot.table,
  };
  const amount = cashQuote(q, buyer, cell);
  if (amount !== null && amount <= (state.seats[buyer]?.cash ?? 0))
    return { kind: 'cash', target, cell, amount };
  const give = swapQuote(q, buyer, cell);
  return give === null ? null : { kind: 'swap', target, cell, give };
}

function nominal(s: MatchState, c: CellIndex): number {
  const d = s.config.board[c];
  if (d?.kind === 'property') return s.config.groups[d.group].price;
  if (d?.kind === 'infra') return s.config.infra.price;
  return 0;
}
