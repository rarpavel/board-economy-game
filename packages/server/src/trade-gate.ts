/**
 * Trade rules the engine cannot check because it knows no time (spec §7 «Життя пропозиції», D25, D161, D231,
 * edge-cases 13). The room refuses a new offer with TRADE_COOLDOWN:
 * - for 20 s (`tradeCooldownSec`) to the same seat after that seat rejected the sender's offer or the offer ran out;
 *   not for the negotiator (spec §9) and not for a debtor in its own debt phase (D48);
 * - when it is the same offer again (the same items, each cash sum within ±10%) and no item of it has changed
 *   since: owner, level, mortgage of its cells, the pass cards of the two seats.
 *
 * The memory lives with the room: after a restart (#63) the cooldowns start empty, which only ever allows more.
 */
import type { ClientIntent } from '@rollisle/protocol';
import type { DomainEvent, MatchState, SeatId, TradeBundle } from '@rollisle/engine';

type Bundle = TradeBundle;

interface Closed {
  readonly give: Bundle;
  readonly get: Bundle;
  /** The items as they were when the offer closed; the block holds while they read the same. */
  readonly items: string;
}

function itemsOf(s: MatchState, from: SeatId, to: SeatId, give: Bundle, get: Bundle): string {
  const cells = [...give.cells, ...get.cells].map((c) => {
    const cell = s.cells[c];
    return `${c}:${cell?.owner ?? '-'}:${cell?.level ?? 0}:${cell?.mortgage === null ? 0 : 1}`;
  });
  const passes = [from, to].map((seat) => s.seats.find((x) => x.seat === seat)?.jailPasses ?? 0);
  return [...cells, ...passes].join('|');
}

const sameCells = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((c) => b.includes(c));

/** «Сума ±10%»: integer arithmetic, measured from the closed offer's sum. */
const near = (now: number, then: number): boolean => Math.abs(now - then) * 10 <= then;

const sameBundle = (a: Bundle, b: Bundle): boolean =>
  sameCells(a.cells, b.cells) && a.jailPass === b.jailPass && near(a.cash, b.cash);

export class TradeGate {
  private seen: MatchState | null;
  /** "from>to" → when the pair's cooldown ends, room clock ms. */
  private readonly until = new Map<string, number>();
  /** "from>to" → the last offer of the pair that was rejected or ran out. */
  private readonly closed = new Map<string, Closed>();

  private readonly cooldownMs: number;

  constructor(cooldownMs: number, state: MatchState | null) {
    this.cooldownMs = cooldownMs;
    this.seen = state;
  }

  /** Whether the room must refuse this action of `seat` now. */
  refuses(s: MatchState, seat: SeatId, action: ClientIntent, now: number): boolean {
    let to: SeatId;
    if (action.type === 'TRADE_OFFER') to = action.to as SeatId;
    else if (action.type === 'TRADE_COUNTER') {
      const o = s.trades[action.offerId];
      // An unknown offer is the engine's to refuse.
      if (o === undefined || o.to !== seat) return false;
      to = o.from;
    } else return false;
    const pair = `${seat}>${to}`;
    const top = s.interrupts.at(-1);
    const ownDebt = top?.kind === 'debt' && top.debtor === seat;
    const negotiator = s.seats.find((x) => x.seat === seat)?.role === 'negotiator';
    // D161: «Змінити» is a new offer of the receiver; the cooldown is set on it, not asked of it.
    if (action.type === 'TRADE_OFFER' && !ownDebt && !negotiator) {
      const until = this.until.get(pair);
      if (until !== undefined && now < until) return true;
    }
    const last = this.closed.get(pair);
    if (last === undefined) return false;
    if (itemsOf(s, seat, to, last.give, last.get) !== last.items) {
      this.closed.delete(pair);
      return false;
    }
    return sameBundle(action.give, last.give) && sameBundle(action.get, last.get);
  }

  /** After every change of the match: remembers offers that were rejected or ran out since the last call. */
  observe(s: MatchState, events: readonly DomainEvent[], now: number): void {
    const before = this.seen;
    this.seen = s;
    for (const e of events) {
      if (e.type !== 'TRADE_REJECTED' && e.type !== 'TRADE_EXPIRED') continue;
      const { from, to, offerId } = e.payload;
      const pair = `${from}>${to}`;
      // D48: an offer of a debtor in its own debt phase leaves no cooldown behind.
      const debt = before?.interrupts.at(-1);
      if (!(debt?.kind === 'debt' && debt.debtor === from))
        this.until.set(pair, now + this.cooldownMs);
      // An offer opened and closed between two calls was never seen; its pair still cools down.
      const o = before?.trades[offerId];
      if (o !== undefined)
        this.closed.set(pair, {
          give: o.give,
          get: o.get,
          items: itemsOf(s, from, to, o.give, o.get),
        });
    }
  }
}
