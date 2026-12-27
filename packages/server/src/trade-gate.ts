/**
 * Trade rules the engine cannot check because it knows no time (spec §6 «Життя пропозиції», D25, D161, D231,
 * edge-cases 13). The room refuses a new offer with TRADE_COOLDOWN:
 * - for 20 s (`tradeCooldownSec`) to the same seat after that seat rejected the sender's offer or the offer ran out;
 *   not for the negotiator (spec §9) and not for a debtor in its own debt phase (D48);
 * - for 5 s (`CANCEL_COOLDOWN_MS`) to the same seat after the sender cancelled its own offer (spec §25 З102, D362):
 *   «запропонувати, скасувати» no longer repeats a card, a sound and a vibration on the receiver without end, and
 *   the one who fixes a wrong sum waits only a moment; same exemptions;
 * - when it is the same offer again (the same items, each cash sum within ±10%) and no item of it has changed
 *   since: owner, level, mortgage of its cells, how many cells of their groups each side holds (З360, D620), the pass
 *   cards of the two seats. The pair keeps its last
 *   `CLOSED_PER_PAIR` closed offers (З103, D363), so two sums in turn do not lift the block.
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
    return `${c}:${cell?.owner ?? '-'}:${cell?.level ?? 0}:${cell?.mortgage === null ? 0 : 1}:${groupHeld(s, c, from, to)}`;
  });
  const passes = [from, to].map((seat) => s.seats.find((x) => x.seat === seat)?.jailPasses ?? 0);
  return [...cells, ...passes].join('|');
}

/**
 * Spec §25 З360 (D620, D25 ✎): how many cells of the cell's group each side holds. A bot sells a group piece only to
 * the one who holds the other two (spec §25 З100), so a buyer who got another piece since may ask the same again.
 */
function groupHeld(s: MatchState, c: number, from: SeatId, to: SeatId): string {
  // A partial state (unit tests of the older rule) has no config; this part is then left out.
  const board = (s as { readonly config?: MatchState['config'] }).config?.board;
  const def = board?.[c];
  if (board === undefined || def?.kind !== 'property') return '';
  let a = 0;
  let b = 0;
  board.forEach((d, i) => {
    if (d.kind !== 'property' || d.group !== def.group) return;
    const owner = s.cells[i]?.owner;
    if (owner === from) a += 1;
    else if (owner === to) b += 1;
  });
  return `${a}/${b}`;
}

const sameCells = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((c) => b.includes(c));

/** «Сума ±10%»: integer arithmetic, measured from the closed offer's sum. */
const near = (now: number, then: number): boolean => Math.abs(now - then) * 10 <= then;

const sameBundle = (a: Bundle, b: Bundle): boolean =>
  sameCells(a.cells, b.cells) && a.jailPass === b.jailPass && near(a.cash, b.cash);

/** З102 (D362): the cooldown after the sender cancelled its own offer, ms. */
export const CANCEL_COOLDOWN_MS = 5000;
/** З103 (D363): closed offers kept per pair for the same-offer block; the oldest goes first. */
export const CLOSED_PER_PAIR = 8;

export class TradeGate {
  private seen: MatchState | null;
  /** "from>to" → when the pair's cooldown ends, room clock ms. */
  private readonly until = new Map<string, number>();
  /** "from>to" → the pair's latest offers that were rejected or ran out, oldest first. */
  private readonly closed = new Map<string, Closed[]>();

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
    const list = this.closed.get(pair);
    if (list === undefined) return false;
    // An offer whose items changed since it closed blocks nothing any more.
    const live = list.filter((c) => itemsOf(s, seat, to, c.give, c.get) === c.items);
    if (live.length === 0) this.closed.delete(pair);
    else if (live.length !== list.length) this.closed.set(pair, live);
    return live.some((c) => sameBundle(action.give, c.give) && sameBundle(action.get, c.get));
  }

  /**
   * After every change of the match: remembers offers that were rejected or ran out since the last call, and
   * cools the pair down after those and after an offer its sender cancelled.
   */
  observe(s: MatchState, events: readonly DomainEvent[], now: number): void {
    const before = this.seen;
    this.seen = s;
    for (const e of events) {
      if (e.type !== 'TRADE_REJECTED' && e.type !== 'TRADE_EXPIRED' && e.type !== 'TRADE_CANCELLED')
        continue;
      const { from, to, offerId } = e.payload;
      const pair = `${from}>${to}`;
      // D48: an offer of a debtor in its own debt phase leaves no cooldown behind.
      const debt = before?.interrupts.at(-1);
      if (!(debt?.kind === 'debt' && debt.debtor === from)) {
        const ms = e.type === 'TRADE_CANCELLED' ? CANCEL_COOLDOWN_MS : this.cooldownMs;
        // A cancel never shortens a longer cooldown that still runs.
        this.until.set(pair, Math.max(this.until.get(pair) ?? 0, now + ms));
      }
      // A cancelled offer was the sender's own to take back: it does not block the same offer again.
      if (e.type === 'TRADE_CANCELLED') continue;
      // An offer opened and closed between two calls was never seen; its pair still cools down.
      const o = before?.trades[offerId];
      if (o !== undefined) {
        // Entries whose items changed block nothing; they go first, so the limit never drops a live one for them.
        const list = [
          ...(this.closed.get(pair) ?? []).filter(
            (c) => itemsOf(s, from, to, c.give, c.get) === c.items,
          ),
          { give: o.give, get: o.get, items: itemsOf(s, from, to, o.give, o.get) },
        ];
        this.closed.set(pair, list.slice(-CLOSED_PER_PAIR));
      }
    }
  }
}
