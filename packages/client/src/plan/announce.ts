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

/** «Залишилось 10 / 5 секунд» of the own timer, once each as the time crosses the mark (not every second). */
export function timerAnnouncement(t: Translate, prevMs: number, nextMs: number): Say | null {
  for (const sec of [5, 10]) {
    if (prevMs > sec * 1000 && nextMs <= sec * 1000 && nextMs > 0) {
      return { level: 'assertive', text: t('ui.a11y.say.left', { sec }) };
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
  readonly speak: (level: Politeness, text: string) => void;
}

/** One message per 500 ms per region; bids once per 2 s; a polite backlog of 3 keeps only the newest. */
export class Announcer {
  private readonly deps: AnnouncerDeps;
  private readonly waiting: Record<Politeness, string[]> = { polite: [], assertive: [] };
  private readonly last: Record<Politeness, number> = {
    polite: -Infinity,
    assertive: -Infinity,
  };
  private readonly armed: Record<Politeness, boolean> = { polite: false, assertive: false };
  private lastBid = -Infinity;

  constructor(deps: AnnouncerDeps) {
    this.deps = deps;
  }

  push(say: Say | null): void {
    if (say === null) return;
    const now = this.deps.now();
    if (say.bid === true) {
      if (now - this.lastBid < BID_GAP_MS) return;
      this.lastBid = now;
    }
    const queue = this.waiting[say.level];
    queue.push(say.text);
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
    const text = queue.shift();
    if (text === undefined) return;
    this.last[level] = this.deps.now();
    this.deps.speak(level, text);
    if (queue.length > 0) this.flush(level);
  }
}
