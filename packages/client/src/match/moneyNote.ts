/**
 * Clarity audit r1 H1: a toast that says why the viewer's cash moved when no card explains it — a tax cell or a round
 * event takes money for the bank, rent goes to or comes from another seat. Pure: the screen passes the seat's last
 * landing cell, so every row is unit-tested.
 */
import type { GameEvent } from '../events/eventQueue.ts';
import { formatAmount, type Locale, type MessageKey, type Translate } from '../i18n/i18n.ts';
import type { SeatNamer } from './seatNames.ts';
import type { RentPart } from './why.ts';

export interface MoneyNoteContext {
  readonly me: number | null;
  readonly t: Translate;
  readonly locale: Locale;
  readonly name: SeatNamer;
  readonly cellName: (cell: number) => string;
  /** The cell the seat last landed on (MOVED `to`), null before its first move. */
  readonly at: (seat: number) => number | null;
  /** Clarity audit r1 M5: why that cell's rent is what it is («група ×2», «рівень 2 ×6», «подія ×0,75»). */
  readonly rentWhy?: (cell: number) => readonly RentPart[];
}

function multText(locale: Locale, bp: number): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(bp / 10000);
}

/** «група ×2 · подія ×0,75», or null for a plain base rent. */
export function rentWhyText(
  t: Translate,
  locale: Locale,
  parts: readonly RentPart[],
): string | null {
  if (parts.length === 0) return null;
  return parts
    .map((p) => {
      switch (p.kind) {
        case 'level':
          return t('ui.money.why.levelBase', {
            level: p.level,
            mult: p.mult,
            base: formatAmount(locale, p.base),
          });
        case 'group':
          return t('ui.money.why.group', { mult: p.mult });
        case 'infra':
          return t('ui.money.why.infra', { n: p.count });
        case 'event':
          return t('ui.money.why.event', { mult: multText(locale, p.multBp) });
        case 'logist':
          return t('ui.money.why.logist', { 'role.name': t('role.logist.name') });
      }
    })
    .join(' · ');
}

export function moneyNote(e: GameEvent, c: MoneyNoteContext): string | null {
  if (e.type !== 'MONEY' || c.me === null) return null;
  const { from, to, cause } = e.payload;
  const amount = formatAmount(c.locale, e.payload.amount);
  if (from === c.me && to === null && (cause === 'tax' || cause === 'globalPay')) {
    const cell = c.at(c.me);
    if (cause === 'globalPay' || cell === null) return c.t('ui.money.eventPay', { amount });
    return c.t('ui.money.tax', { cell: c.cellName(cell), amount });
  }
  if (cause !== 'rent' || from === null || to === null) return null;
  const at = c.at(from);
  const why = (text: string): string => {
    const w = at === null ? null : rentWhyText(c.t, c.locale, c.rentWhy?.(at) ?? []);
    return w === null ? text : c.t('ui.money.withWhy', { text, why: w });
  };
  if (from === c.me) {
    if (at === null) return c.t('ui.a11y.say.rent', { nick: c.name(to), amount });
    return why(c.t('ui.money.rentPaid', { nick: c.name(to), amount, cell: c.cellName(at) }));
  }
  if (to !== c.me || at === null) return null;
  return why(c.t('ui.money.rentGot', { nick: c.name(from), amount, cell: c.cellName(at) }));
}

/**
 * Scenario audit r1 group 5 H1: the seat picked a role and the room gave it another (an earlier seat in D104 order
 * kept the same pick). Says who has the picked role and which one this seat got; null when the pick stood.
 */
export function lostRoleText(
  t: Translate,
  roles: readonly (string | null)[],
  me: number | null,
  picked: string | null,
  name: SeatNamer,
): string | null {
  if (me === null || picked === null) return null;
  const got = roles[me] ?? null;
  if (got === null || got === picked) return null;
  const holder = roles.findIndex((r, seat) => r === picked && seat !== me);
  if (holder < 0) return null;
  return t('ui.role.lost', {
    picked: t(`role.${picked}.name` as MessageKey),
    nick: name(holder),
    got: t(`role.${got}.name` as MessageKey),
  });
}
