/**
 * The match journal (spec §14 «Кожна подія дублюється текстом у журналі», UX v2 §7.1 item 6, ux-spec-v2 §8 row 11
 * «Вкладки шторки»): lines for the events that are not spoken by «План» or shown as a toast. Spoken lines and toasts
 * join the journal where they are made. Nicks are not declined: the colon form as in UX v2 §7.2.
 */
import type { WireEvent } from '@rollisle/protocol';
import type { State } from '../board/model.ts';
import { seatNumber, type SeatNamer } from './seatNames.ts';
import { formatAmount, type Locale, type Translate } from '../i18n/i18n.ts';
import { cardKey } from './CardPanel.tsx';

export interface JournalContext {
  readonly t: Translate;
  readonly locale: Locale;
  readonly cellName: (cell: number) => string;
  /** The event sent the player to «Затримка» for three doubles: the toast already says so. */
  readonly threeDoubles?: boolean;
  /** Round-2 audit H7: the seat's nick; the seat number without it. */
  readonly name?: SeatNamer;
  /**
   * Scenario audit r1 group 2 M5: the cells `seat` got from `from` in the trade just accepted (state `tradeMoves`); the
   * line then says what went where, not only who traded.
   */
  readonly tradeGot?: (seat: number, from: number) => readonly number[];
  /** Scenario audit r1 group 2 H3: the substitute bot plays this seat now, so its purchase is marked as the bot's. */
  readonly substitute?: (seat: number) => boolean;
  /**
   * Scenarios r4 group 2 L-2: the seat surrendered earlier. A surrender ends in its own BANKRUPT (engine forfeit),
   * so that line would say «Банкрутство» right after «Здача» for the same player.
   */
  readonly surrendered?: (seat: number) => boolean;
}

/** A card's title; a card without copy (never in a valid pack) gives no line rather than a broken screen. */
function cardTitle(c: JournalContext, id: unknown): string | null {
  try {
    return c.t(cardKey(String(id), 'title'));
  } catch {
    return null;
  }
}

/** A journal line for `e`, or null when the event is spoken, shown as a toast, or not worth a line. */
export function journalLine(e: WireEvent, c: JournalContext): string | null {
  const p = e.payload as Record<string, unknown>;
  const nick = (seat: unknown): string => (c.name ?? seatNumber)(Number(seat));
  const cell = (): string => c.cellName(Number(p['cell']));
  switch (e.type) {
    case 'ROUND_STARTED':
      return c.t('ui.plan.round', { round: String(p['round']) });
    case 'PROPERTY_BOUGHT':
      return c.t(
        c.substitute?.(Number(p['seat'])) === true ? 'ui.log.boughtBySubstitute' : 'ui.log.bought',
        {
          nick: nick(p['seat']),
          cell: cell(),
          amount: formatAmount(c.locale, Number(p['price'])),
        },
      );
    case 'UPGRADE_BUILT':
      return c.t('ui.log.built', {
        nick: nick(p['seat']),
        cell: cell(),
        level: String(p['level']),
      });
    case 'UPGRADE_SOLD':
      return c.t('ui.log.sold', { nick: nick(p['seat']), cell: cell(), level: String(p['level']) });
    case 'MORTGAGED':
      return c.t('ui.log.mortgaged', { nick: nick(p['seat']), cell: cell() });
    case 'REDEEMED':
      return c.t('ui.log.redeemed', { nick: nick(p['seat']), cell: cell() });
    // AUCTION_CLOSED: the «Продано» toast is the line.
    case 'CARD_DRAWN': {
      const title = cardTitle(c, p['card']);
      return title === null ? null : `${nick(p['seat'])}: ${title}`;
    }
    case 'GLOBAL_DRAWN': {
      const title = cardTitle(c, p['card']);
      return title === null ? null : c.t('ui.plan.global', { title });
    }
    case 'TRADE_ACCEPTED': {
      const [a, b] = [Number(p['from']), Number(p['to'])];
      const got = (seat: number, from: number): string | null => {
        const cells = c.tradeGot?.(seat, from) ?? [];
        return cells.length === 0
          ? null
          : c.t('ui.log.tradeGot', {
              nick: nick(seat),
              what: cells.map((x) => `«${c.cellName(x)}»`).join(', '),
            });
      };
      return [c.t('ui.log.trade', { a: nick(a), b: nick(b) }), got(a, b), got(b, a)]
        .filter((x) => x !== null)
        .join('. ');
    }
    case 'MONEY':
      // The cash side of a trade (engine pays the net after TRADE_ACCEPTED).
      return p['cause'] === 'trade' && typeof p['from'] === 'number' && typeof p['to'] === 'number'
        ? c.t('ui.log.tradeCash', {
            from: nick(p['from']),
            to: nick(p['to']),
            amount: formatAmount(c.locale, Number(p['amount'])),
          })
        : null;
    case 'JAILED':
      return c.threeDoubles === true ? null : `${nick(p['seat'])}: ${c.t('term.jail')}`;
    case 'TURN_SKIPPED':
      return c.t('ui.log.skipped', { nick: nick(p['seat']) });
    case 'BANKRUPT':
      return c.surrendered?.(Number(p['seat'])) === true
        ? null
        : c.t('ui.log.bankrupt', { nick: nick(p['seat']) });
    case 'SURRENDERED':
      return c.t('ui.log.surrendered', { nick: nick(p['seat']) });
    default:
      return null;
  }
}

/** Cells `seat` got from `from` in the trade of this round, by the state's `tradeMoves` (D-trade reverse lock). */
export function tradeGot(state: State | null, seat: number, from: number): number[] {
  if (state === null) return [];
  return Object.entries(state.tradeMoves)
    .filter(
      ([, mv]) =>
        mv !== undefined && mv.from === from && mv.to === seat && mv.round === state.round,
    )
    .map(([cell]) => Number(cell))
    .filter((cell) => state.cells[cell]?.owner === seat);
}

/**
 * Round-2 audit (u1 M9): the seat a journal line of `e` is about, for its flag and colour; null for a line about no one
 * seat (a round, a global card, a trade between two).
 */
export function journalSeat(e: WireEvent): number | null {
  const seat = (e.payload as Record<string, unknown>)['seat'];
  switch (e.type) {
    case 'PROPERTY_BOUGHT':
    case 'UPGRADE_BUILT':
    case 'UPGRADE_SOLD':
    case 'MORTGAGED':
    case 'REDEEMED':
    case 'CARD_DRAWN':
    case 'JAILED':
    case 'TURN_SKIPPED':
    case 'BANKRUPT':
    case 'SURRENDERED':
      return typeof seat === 'number' ? seat : null;
    default:
      return null;
  }
}
