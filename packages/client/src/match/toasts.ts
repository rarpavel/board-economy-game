/**
 * Toasts for room notices (texts-v1 §4.12) and rejected actions (texts-v1 §4.14), issue 174. Pure: the screen passes
 * the translator, the state at the notice and what it remembers (the card option the room chose, whether this seat
 * picked a role), so every row is unit-tested.
 */
import type { RejectionCode, ServerMessage, WireEvent } from '@rollisle/protocol';
import type { SkinManifest } from '@rollisle/skins';
import type { GameEvent } from '../events/eventQueue.ts';
import type { Config, State } from '../board/model.ts';
import { seatNumber, type SeatNamer } from './seatNames.ts';
import { formatAmount, type Locale, type MessageKey, type Translate } from '../i18n/i18n.ts';
import { cardKey, cellName } from './CardPanel.tsx';
import { cardDef, optionValues } from './cards.ts';

type Notice = Extract<ServerMessage, { type: 'notice' }>['notice'];

/**
 * Key of the toast for each rejection code; null where the screen already says it in place (a late bid has
 * «Ставка не встигла» on the auction card, §6.5).
 */
export const REJECTION_TOASTS: Readonly<Record<RejectionCode, MessageKey | null>> = {
  NOT_YOUR_TURN: 'ui.reject.notYourTurn',
  WRONG_PHASE: 'ui.reject.wrongPhase',
  BLOCKED_BY_INTERRUPT: 'ui.reject.interrupt',
  INSUFFICIENT_CASH: 'ui.reject.noCash',
  NOT_OWNER: 'ui.reject.notOwner',
  GROUP_INCOMPLETE: 'ui.reject.groupIncomplete',
  GROUP_HAS_MORTGAGE: 'ui.reject.groupMortgage',
  MAX_LEVEL: 'ui.reject.maxLevel',
  LEVEL_COOLDOWN: 'ui.reject.levelCooldown',
  HAS_UPGRADES: 'ui.reject.hasLevels',
  NOT_MORTGAGED: 'ui.reject.notMortgaged',
  ALREADY_MORTGAGED: 'ui.reject.mortgaged',
  BID_TOO_LOW: null,
  STALE_HIGH: null,
  ALREADY_HIGH_BIDDER: 'ui.reject.topBid',
  PASSED: 'ui.reject.passed',
  NOT_ELIGIBLE: 'ui.reject.notEligible',
  BID_ABOVE_CAP: 'ui.reject.aboveCap',
  TRADE_LAST_ROUND: 'ui.reject.tradeLastRound',
  TRADE_REVERSE_BLOCKED: 'ui.reject.tradeReverse',
  TRADE_LIMIT: 'ui.reject.tradeLimit',
  TRADE_COOLDOWN: 'ui.reject.tradeCooldown',
  TRADE_STALE: 'ui.reject.tradeStale',
  TRADE_UNFAIR: 'ui.reject.tradeUnfair',
  TRADE_ITEM_UNAVAILABLE: 'ui.reject.tradeItem',
  TRADE_GROUP_UPGRADED: 'ui.reject.tradeLevels',
  JAIL_PASS_LIMIT: 'ui.reject.passLimit',
  DEBT_NOT_COVERED: 'ui.reject.debtOpen',
  BANKRUPTCY_NOT_ALLOWED: 'ui.reject.noBankruptcy',
  DEBT_ACTION_NOT_ALLOWED: 'ui.reject.debtAction',
  DEBTOR_CASH_DECREASE: 'ui.reject.debtCash',
  CASH_RESERVE_10PCT: 'ui.reject.reserve',
  OFFER_CHANGED: 'ui.reject.offerChanged',
  CHOICE_DISABLED: 'ui.reject.choiceOff',
  ROLE_TAKEN: 'ui.reject.roleTaken',
  ROLE_NOT_OFFERED: 'ui.reject.roleNotOffered',
  MATCH_FINISHED: 'ui.reject.finished',
  INVALID_MESSAGE: 'ui.reject.generic',
  FRAME_TOO_LARGE: 'ui.reject.generic',
  RATE_LIMITED: 'ui.reject.rateLimited',
  NOT_YOUR_SEAT: 'ui.reject.generic',
  INTERNAL_ERROR: 'ui.reject.serverError',
  NOT_HOST: 'ui.reject.notHost',
  // The match stands while the server cannot save it (#63); same line as the banner.
  STORAGE_PAUSED: 'ui.banner.serverRestore',
};

export function rejectionText(t: Translate, code: RejectionCode): string | null {
  const key = REJECTION_TOASTS[code];
  return key === null ? null : t(key, { 'term.pass': t('term.pass') });
}

/** Label of a card option the room chose (`card.N.opt1|2` with its amount and cell). */
export function cardOptionLabel(
  t: Translate,
  locale: Locale,
  config: Config,
  round: number,
  card: string,
  option: 0 | 1,
  skin: SkinManifest | null = null,
): string | null {
  const def = cardDef(config, card);
  if (def === null || def.effect.type !== 'choice') return null;
  const effect = def.effect.options[option];
  const v = optionValues(effect, round);
  return t(cardKey(card, option === 0 ? 'opt1' : 'opt2'), {
    amount: v.amount === undefined ? '' : formatAmount(locale, v.amount),
    cell: v.cell === undefined ? '' : cellName(t, v.cell, skin, locale),
    'term.pass': t('term.pass'),
  });
}

/** What a seat raised to pay a debt: the cells it sold levels on (one entry per level) and those it pledged. */
export interface Raised {
  readonly sold: readonly number[];
  readonly pledged: readonly number[];
}

/**
 * З462: what each seat sold and pledged in one batch. A seat that went bankrupt in it is left out: its levels went
 * with everything else, and the bankruptcy says so itself.
 */
export function raisedBySeat(events: readonly WireEvent[]): ReadonlyMap<number, Raised> {
  const sums = new Map<number, { sold: number[]; pledged: number[] }>();
  const out = new Set<number>();
  for (const e of events) {
    const seat = e.payload?.['seat'];
    const cell = e.payload?.['cell'];
    if (typeof seat !== 'number') continue;
    if (e.type === 'BANKRUPT') out.add(seat);
    if ((e.type !== 'UPGRADE_SOLD' && e.type !== 'MORTGAGED') || typeof cell !== 'number') continue;
    const sum = sums.get(seat) ?? { sold: [], pledged: [] };
    (e.type === 'UPGRADE_SOLD' ? sum.sold : sum.pledged).push(cell);
    sums.set(seat, sum);
  }
  for (const seat of out) sums.delete(seat);
  return sums;
}

/** How many cells a debt toast names before «і ще N». */
const RAISED_NAMES = 2;

/** «продано рівні: Бориспіль ×2; заставлено: Пирятин»; null when nothing was raised. */
function raisedText(t: Translate, raised: Raised | null, ctx: NoticeContext): string | null {
  if (raised === null) return null;
  const list = (cells: readonly number[]): string => {
    const count = new Map<number, number>();
    for (const c of cells) count.set(c, (count.get(c) ?? 0) + 1);
    const names = [...count].map(([c, n]) => {
      const name = cellName(t, c, ctx.skin ?? null, ctx.locale);
      return n > 1 ? `${name} ×${n}` : name;
    });
    const rest = names.length - RAISED_NAMES;
    const shown = names.slice(0, RAISED_NAMES).join(', ');
    return rest > 0 ? t('ui.debt.raised.more', { cells: shown, count: rest }) : shown;
  };
  const parts = [
    ...(raised.sold.length > 0 ? [t('ui.debt.raised.sold', { cells: list(raised.sold) })] : []),
    ...(raised.pledged.length > 0
      ? [t('ui.debt.raised.pledged', { cells: list(raised.pledged) })]
      : []),
  ];
  return parts.length === 0 ? null : parts.join('; ');
}

export interface NoticeContext {
  /** This client's seat; null for a spectator. */
  readonly me: number | null;
  /** The state at the notice (the room sends it just before). */
  readonly state: State;
  /** Whether this seat picked its role before the role pick timed out. */
  readonly pickedRole: boolean;
  /** Label of the option the room chose on a card timeout, from that step's CARD_RESOLVED. */
  readonly cardOption: string | null;
  /**
   * Scenario audit r1 group 2 H3: the purchase the room made on a buy timeout (D249: bought at nominal when the cash
   * covers it), from that step's PROPERTY_BOUGHT; null or absent = the property went to auction.
   */
  readonly bought?: { readonly cell: number; readonly price: number } | null;
  /** З462: what the seat of a debt timeout sold and pledged, from that step's events; null or absent = nothing. */
  readonly raised?: Raised | null;
  /** The room's pack and the viewer's locale for cell names; without them a cell shows as its number. */
  readonly skin?: SkinManifest | null;
  readonly locale?: Locale;
  /** Round-2 audit H7: the seat's nick; the seat number without it. */
  readonly name?: SeatNamer;
}

/**
 * Toast of a room notice, or null when §4.12 shows nothing to this viewer. An expired offer is left to the
 * TRADE_EXPIRED event, which already shows `ui.toast.timeout.offer` to its sender.
 */
export function noticeText(t: Translate, n: Notice, ctx: NoticeContext): string | null {
  if (n.kind === 'emergency') return t('ui.toast.emergency', { sec: n.sec });
  // A storage pause is a banner for as long as it lasts (#63), not a toast; so are the solo pause and
  // «Продовжити?» (#68).
  if (n.kind !== 'timeout') return null;
  const mine = n.seat !== null && n.seat === ctx.me;
  const nick = n.seat === null ? '' : (ctx.name ?? seatNumber)(n.seat);
  switch (n.scope) {
    case 'rolePick': {
      if (ctx.me === null || ctx.pickedRole) return null;
      const role = ctx.state.seats.find((s) => s.seat === ctx.me)?.role ?? null;
      return role === null
        ? null
        : t('ui.toast.timeout.rolePick', { 'role.name': t(`role.${role}.name`) });
    }
    case 'roll':
      return mine ? t('ui.toast.timeout.roll') : null;
    case 'end':
      return mine ? t('ui.toast.timeout.end') : null;
    case 'jail':
      return mine ? t('ui.toast.timeout.jail') : null;
    case 'card':
      // Scenario audit r3 group 2 L-8 (spec §25 З445): the others hear what the game chose for that seat, too.
      if (ctx.cardOption === null || n.seat === null) return null;
      return mine
        ? t('ui.toast.timeout.card', { option: ctx.cardOption })
        : t('ui.toast.timeout.card.others', { nick, option: ctx.cardOption });
    case 'buy': {
      const bought = ctx.bought ?? null;
      if (bought !== null) {
        const name = cellName(t, bought.cell, ctx.skin ?? null, ctx.locale);
        const amount = formatAmount(ctx.locale ?? 'uk', bought.price);
        return mine
          ? t('ui.toast.timeout.bought', { cell: name, amount })
          : t('ui.toast.timeout.bought.others', { nick, cell: name, amount });
      }
      const cell = ctx.state.seats.find((s) => s.seat === n.seat)?.position;
      if (cell === undefined) return null;
      const name = cellName(t, cell, ctx.skin ?? null, ctx.locale);
      return mine
        ? t('ui.toast.timeout.buy', { cell: name })
        : t('ui.toast.timeout.buy.others', { cell: name });
    }
    case 'debt': {
      const what = raisedText(t, ctx.raised ?? null, ctx);
      if (what !== null)
        return mine
          ? t('ui.toast.timeout.debtRaised', { what })
          : t('ui.toast.timeout.debtRaised.others', { nick, what });
      return mine ? t('ui.toast.timeout.debt') : t('ui.toast.timeout.debt.others', { nick });
    }
    case 'auction':
      return t(ctx.me === null ? 'ui.toast.timeout.auction.others' : 'ui.toast.timeout.auction');
    case 'offer':
      return null;
  }
}

/**
 * «Три дублі» (texts-v1 §4.12): the third double in a row sends the seat to the hold straight from its dice, with
 * no move in between (the corner and the hold's own rolls come after a MOVED or without a JAILED).
 */
export function threeDoublesText(
  t: Translate,
  previous: GameEvent | null,
  e: GameEvent,
  me: number | null,
  name: SeatNamer = seatNumber,
): string | null {
  if (e.type !== 'JAILED' || previous?.type !== 'DICE_ROLLED') return null;
  if (previous.payload.seat !== e.payload.seat) return null;
  const jail = t('term.jail');
  return e.payload.seat === me
    ? t('ui.toast.threeDoubles', { 'term.jail': jail })
    : t('ui.toast.threeDoubles.others', {
        nick: name(e.payload.seat),
        'term.jail': jail,
      });
}

/** The viewer's doubles this turn, and whether the warning of a third one was shown (clarity audit r1 M4). */
export interface DoublesWatch {
  readonly count: number;
  readonly warned: boolean;
}
export const NO_DOUBLES: DoublesWatch = { count: 0, warned: false };

/**
 * Clarity audit r1 M4: the hold hint came only after the third double. After the viewer's second double, as the token
 * lands, one toast says that a third sends it to «Затримка». A double that frees from «Затримка» does not count
 * (engine `roll`: no extra roll there).
 */
export function doublesWarning(
  t: Translate,
  watch: DoublesWatch,
  e: GameEvent,
  me: number | null,
): { readonly watch: DoublesWatch; readonly text: string | null } {
  const mine = (seat: number): boolean => me !== null && seat === me;
  switch (e.type) {
    case 'TURN_STARTED':
      return { watch: NO_DOUBLES, text: null };
    case 'DICE_ROLLED': {
      if (!mine(e.payload.seat)) return { watch, text: null };
      const [a, b] = e.payload.dice;
      return { watch: { ...watch, count: a === b ? watch.count + 1 : watch.count }, text: null };
    }
    case 'RELEASED':
      return mine(e.payload.seat) ? { watch: NO_DOUBLES, text: null } : { watch, text: null };
    case 'MOVED':
      if (!mine(e.payload.seat) || watch.count !== 2 || watch.warned) return { watch, text: null };
      return {
        watch: { ...watch, warned: true },
        text: t('ui.toast.doublesTwo', { 'term.jail': t('term.jail') }),
      };
    default:
      return { watch, text: null };
  }
}
