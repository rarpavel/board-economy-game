/**
 * Live announcements of «План» (UX v2 §7.2, issue 106 decision 4): which projected events are spoken, at which level,
 * and the queue that paces them. Pure apart from the injected clock and scheduler, so every row is unit-tested.
 */
import type { WireEvent } from '@rollisle/protocol';
import { seatNumber, type SeatNamer } from '../match/seatNames.ts';
import { formatAmount, type Locale, type Translate } from '../i18n/i18n.ts';
import type { Politeness } from './planLayer.ts';

export interface Say {
  readonly text: string;
  readonly level: Politeness;
  /** Auction bids: at most one per 2 s (UX v2 §7.2). */
  readonly bid?: boolean;
  /**
   * Round 2 u4 M3: what the journal writes instead of `text`. A reminder of the clock is spoken but is not an event: null
   * keeps «Залишилось 10 секунд» out, and «Твій хід. 32 секунди» is written as «Твій хід».
   */
  readonly journal?: string | null;
}

export interface SayContext {
  readonly me: number | null;
  readonly t: Translate;
  readonly locale: Locale;
  readonly cellName: (cell: number) => string;
  /** The dice of the roll this move belongs to; the move is spoken with them. */
  readonly dice: readonly [number, number] | null;
  /** Seconds on the own step timer at «Твій хід», null without timers. */
  readonly stepSec: number | null;
  /** Round-2 audit H7: the seat's nick; the seat number without it. */
  readonly name?: SeatNamer;
}

export function announcement(e: WireEvent, c: SayContext): Say | null {
  const p = e.payload as Record<string, unknown>;
  const nick = c.name ?? seatNumber;
  const amount = (): string => formatAmount(c.locale, Number(p['amount']));
  switch (e.type) {
    case 'TURN_STARTED':
      if (p['seat'] !== c.me) return null;
      return {
        level: 'assertive',
        text:
          c.stepSec === null
            ? c.t('ui.a11y.say.yourTurnFree')
            : c.t('ui.a11y.say.yourTurn', { sec: c.stepSec }),
      };
    case 'MOVED':
      if (c.dice === null) return null;
      return {
        level: 'polite',
        text: c.t('ui.a11y.say.move', {
          nick: nick(Number(p['seat'])),
          a: String(c.dice[0]),
          b: String(c.dice[1]),
          cell: c.cellName(Number(p['to'])),
        }),
      };
    case 'MONEY':
      if (p['cause'] !== 'rent' || p['to'] === null) return null;
      return {
        level: 'polite',
        text: c.t('ui.a11y.say.rent', { nick: nick(Number(p['to'])), amount: amount() }),
      };
    case 'DEBT_OPENED':
      if (p['debtor'] !== c.me) return null;
      return { level: 'assertive', text: c.t('ui.a11y.say.debt', { amount: amount() }) };
    case 'AUCTION_OPENED':
      return {
        level: 'assertive',
        text: c.t('ui.a11y.say.auction', { cell: c.cellName(Number(p['cell'])) }),
      };
    case 'BID_PLACED':
      return {
        level: 'polite',
        bid: true,
        text: c.t('ui.auction.high', { amount: amount(), nick: nick(Number(p['seat'])) }),
      };
    case 'TRADE_OFFERED':
    case 'TRADE_COUNTERED':
      if (p['to'] !== c.me) return null;
      return {
        level: 'assertive',
        text: c.t('ui.a11y.say.trade', { nick: nick(Number(p['from'])) }),
      };
    default:
      return null;
  }
}

/**
 * Round 2 u4 M3: the journal marks the own turn as «Твій хід», without the seconds the voice reads out.
 * Clarity check r1: a rent the viewer paid or got is in the journal once, as the money toast that says what for
 * («Рента → Бот 1: 6 за «Цукрова лавка»»), not also as the bare «Рента → Бот 1: 6».
 */
export function journalSay(
  e: WireEvent,
  say: Say | null,
  t: Translate,
  me: number | null = null,
): Say | null {
  if (say === null) return say;
  if (e.type === 'TURN_STARTED') return { ...say, journal: t('ui.a11y.say.yourTurnFree') };
  if (e.type === 'MONEY' && me !== null) {
    const p = e.payload as Record<string, unknown>;
    if (p['cause'] === 'rent' && (p['from'] === me || p['to'] === me))
      return { ...say, journal: null };
  }
  return say;
}

/**
 * Spec §25 З1000: several people on one device. `own` is said to the one who holds it; the journal they all read gets
 * the line as anyone at the table would have it (`open`), or none.
 */
export function tableSay(own: Say | null, open: Say | null): Say | null {
  if (own === null) return open;
  if (open === null) return { ...own, journal: null };
  return { ...own, journal: open.journal === undefined ? open.text : open.journal };
}

/** Scenario audit r2 group 7 M-5: what a screen reader hears from the journal alone (purchases, levels, event cards). */
const SPOKEN_LINES: ReadonlySet<string> = new Set([
  'PROPERTY_BOUGHT',
  'UPGRADE_BUILT',
  'CARD_DRAWN',
  'GLOBAL_DRAWN',
]);

/**
 * Scenario audit r2 group 7 M-5 (spec §14, UX v2 §7.2): a purchase, a new level and an event card, the player's own or
 * a rival's, are spoken politely with the journal's own line, so a screen reader hears what happened without going to
 * the journal. The line is already in the journal: the announcement does not write it again.
 */
export function lineSay(
  e: WireEvent,
  line: string | null,
  detail: string | null = null,
): Say | null {
  if (line === null || !SPOKEN_LINES.has(e.type)) return null;
  // Scenario audit r3 group 7 M-6: the player's own event card also says what it does, which the journal leaves out.
  const text = detail === null ? line : `${line}. ${detail}`;
  return { level: 'polite', text, journal: null };
}

/** Round-2 audit (u1 M9): the seat an announcement of `e` is about, for its flag in the journal. */
export function announcementSeat(e: WireEvent): number | undefined {
  const p = e.payload as Record<string, unknown>;
  const key =
    e.type === 'MOVED' || e.type === 'BID_PLACED'
      ? 'seat'
      : e.type === 'MONEY'
        ? 'to'
        : e.type === 'TRADE_OFFERED' || e.type === 'TRADE_COUNTERED'
          ? 'from'
          : null;
  const seat = key === null ? null : p[key];
  return typeof seat === 'number' ? seat : undefined;
}

/** «Залишилось 10 / 5 секунд» of the own timer, once each as the time crosses the mark (not every second). */
export function timerAnnouncement(t: Translate, prevMs: number, nextMs: number): Say | null {
  for (const sec of [5, 10]) {
    if (prevMs > sec * 1000 && nextMs <= sec * 1000 && nextMs > 0) {
      return { level: 'assertive', journal: null, text: t('ui.a11y.say.left', { sec }) };
    }
  }
  return null;
}

/** Spacing of messages in one region, and of bids. */
export const REGION_GAP_MS = 500;
export const BID_GAP_MS = 2000;
/** Older polite messages are dropped once this many wait. */
export const POLITE_BACKLOG = 3;

export interface AnnouncerDeps {
  readonly now: () => number;
  readonly schedule: (fn: () => void, ms: number) => void;
  /**
   * `seat`: the seat the line is about (journal flag), when the announcement names one. `journal`: the journal's own
   * line for it, null for none (round 2 u4 M3).
   */
  readonly speak: (level: Politeness, text: string, seat?: number, journal?: string | null) => void;
}

/** One message per 500 ms per region; bids once per 2 s; a polite backlog of 3 keeps only the newest. */
export class Announcer {
  private readonly deps: AnnouncerDeps;
  private readonly waiting: Record<Politeness, { say: Say; seat: number | undefined }[]> = {
    polite: [],
    assertive: [],
  };
  private readonly last: Record<Politeness, number> = {
    polite: -Infinity,
    assertive: -Infinity,
  };
  private readonly armed: Record<Politeness, boolean> = { polite: false, assertive: false };
  private lastBid = -Infinity;

  constructor(deps: AnnouncerDeps) {
    this.deps = deps;
  }

  /** `seat`: the seat the line is about, handed on to `speak` for the journal. */
  push(say: Say | null, seat?: number): void {
    if (say === null) return;
    const now = this.deps.now();
    if (say.bid === true) {
      if (now - this.lastBid < BID_GAP_MS) return;
      this.lastBid = now;
    }
    const queue = this.waiting[say.level];
    queue.push({ say, seat });
    if (say.level === 'polite' && queue.length >= POLITE_BACKLOG) queue.splice(0, queue.length - 1);
    this.flush(say.level);
  }

  private flush(level: Politeness): void {
    if (this.armed[level]) return;
    const queue = this.waiting[level];
    if (queue.length === 0) return;
    const wait = this.last[level] + REGION_GAP_MS - this.deps.now();
    if (wait > 0) {
      this.armed[level] = true;
      this.deps.schedule(() => {
        this.armed[level] = false;
        this.flush(level);
      }, wait);
      return;
    }
    const next = queue.shift();
    if (next === undefined) return;
    this.last[level] = this.deps.now();
    if (next.say.journal !== undefined)
      this.deps.speak(level, next.say.text, next.seat, next.say.journal);
    else if (next.seat === undefined) this.deps.speak(level, next.say.text);
    else this.deps.speak(level, next.say.text, next.seat);
    if (queue.length > 0) this.flush(level);
  }
}
