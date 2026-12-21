/**
 * The match journal (spec §14 «Кожна подія дублюється текстом у журналі», UX v2 §7.1 item 6, ux-spec-v2 §8 row 11
 * «Вкладки шторки»): lines for the events that are not spoken by «План» or shown as a toast. Spoken lines and toasts
 * join the journal where they are made. Nicks are not declined: the colon form as in UX v2 §7.2.
 */
import type { WireEvent } from '@rollisle/protocol';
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
      return c.t('ui.log.bought', {
        nick: nick(p['seat']),
        cell: cell(),
        amount: formatAmount(c.locale, Number(p['price'])),
      });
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
    case 'TRADE_ACCEPTED':
      return c.t('ui.log.trade', { a: nick(p['from']), b: nick(p['to']) });
    case 'JAILED':
      return c.threeDoubles === true ? null : `${nick(p['seat'])}: ${c.t('term.jail')}`;
    case 'TURN_SKIPPED':
      return c.t('ui.log.skipped', { nick: nick(p['seat']) });
    case 'BANKRUPT':
      return c.t('ui.log.bankrupt', { nick: nick(p['seat']) });
    case 'SURRENDERED':
      return c.t('ui.log.surrendered', { nick: nick(p['seat']) });
    default:
      return null;
  }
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
