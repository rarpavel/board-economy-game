/**
 * Ledger hints of one match (#96 decisions 1–5): which hint goes to which person after an action, the D154 budget
 * it adds, and the batched `user_ledger` writes. The rules themselves are `hintsFor` / `learnedBy` (protocol).
 *
 * - Hints go only to people (bots and substitutes get none); `hints: false` from the join turns them off for that
 *   person, except in «Перша гра» (`mandatory`, D117, #95).
 * - The 5 s budget (D154) is added only when a line hint goes to the seat the match waits on: that seat's next
 *   decision timer starts 5 s later. On-card hints (L01, L02, L09) add nothing.
 * - Learning is recorded for every person, hints on or off, so a learned concept never comes back.
 * - Writes are batched: queued per action, saved when a turn starts and when the match ends (decision 3).
 */
import type { CellIndex, DomainEvent, MatchState, SeatId } from '@rollisle/engine';
import {
  afterShown,
  HINT_BUDGET_MS,
  hintsFor,
  isLineHint,
  learnedBy,
  type HintMessage,
  type Ledger,
  type LedgerConcept,
  type OfferButton,
} from '@rollisle/protocol';
import type { LedgerRow, LedgerStore } from './store.ts';

export interface HintSeat {
  readonly seat: SeatId;
  /** null = no account (tests, stage A rooms): the ledger lives in memory for this match only. */
  readonly userId: string | null;
  /** The person's «Підказки» setting from the join (decision 5). */
  readonly hints: boolean;
}

export interface HintsResult {
  readonly sends: ReadonlyMap<SeatId, readonly HintMessage[]>;
  /** Added to the next decision timer's start (D154): HINT_BUDGET_MS or 0. */
  readonly budgetMs: number;
}

type Offer = (seat: SeatId, target: SeatId, cell: CellIndex) => OfferButton | null;

interface SeatLedger {
  readonly seat: HintSeat;
  /** The current «Підказки» choice (a rejoin may change it). */
  hints: boolean;
  ledger: Ledger;
  readonly sentInMatch: Set<LedgerConcept>;
  lineTurnId: number | null;
}

export class RoomHints {
  private readonly seats = new Map<SeatId, SeatLedger>();
  private readonly mandatory: boolean;
  private readonly store: LedgerStore | null;
  private readonly cooldownMs: number;
  private readonly onError: (e: unknown) => void;
  /** Rejections by seat pair "from>to", ms, for the negotiator's L14 (offer again without the cooldown). */
  private readonly rejectedAt = new Map<string, number>();
  private readonly dirty = new Map<string, LedgerRow>();
  private saving: Promise<void> = Promise.resolve();

  constructor(
    seats: readonly HintSeat[],
    opts: {
      readonly mandatory: boolean;
      readonly store: LedgerStore | null;
      /** The room's trade cooldown, ms (RoomSettings.tradeCooldownSec). */
      readonly tradeCooldownMs: number;
      readonly onError: (e: unknown) => void;
    },
  ) {
    for (const s of seats)
      this.seats.set(s.seat, {
        seat: s,
        hints: s.hints,
        ledger: {},
        sentInMatch: new Set(),
        lineTurnId: null,
      });
    this.mandatory = opts.mandatory;
    this.store = opts.store;
    this.cooldownMs = opts.tradeCooldownMs;
    this.onError = opts.onError;
  }

  /** Loads the people's ledgers; on a storage error they play with empty ones (hints may repeat, nothing breaks). */
  async load(): Promise<void> {
    const ids = [...this.seats.values()].flatMap((s) =>
      s.seat.userId === null ? [] : [s.seat.userId],
    );
    if (this.store === null || ids.length === 0) return;
    try {
      const loaded = await this.store.load(ids);
      for (const s of this.seats.values()) {
        if (s.seat.userId === null) continue;
        // Merge with what this match already learned before the load answered.
        const stored = loaded.get(s.seat.userId) ?? {};
        s.ledger = mergeLedgers(stored, s.ledger);
      }
    } catch (e) {
      this.onError(e);
    }
  }

  /** After the room applied actions: `before` = the state at the previous call. */
  observe(
    before: MatchState,
    after: MatchState,
    events: readonly DomainEvent[],
    now: number,
    offer: Offer,
    /** Whether the person sits at the table now; an absent seat gets no hint (nobody would see it). */
    present: (seat: SeatId) => boolean = () => true,
  ): HintsResult {
    const sends = new Map<SeatId, HintMessage[]>();
    let budgetMs = 0;
    const waitsOn = waitingSeat(after);
    for (const s of this.seats.values()) {
      const seat = s.seat.seat;
      for (const c of learnedBy({ seat, before, after, events })) this.learn(s, c);
      if ((!s.hints && !this.mandatory) || !present(seat)) continue;
      const turnId = after.turn?.turnId ?? null;
      const hs = hintsFor({
        seat,
        before,
        after,
        events,
        ledger: s.ledger,
        sentInMatch: s.sentInMatch,
        lineSentThisTurn: turnId !== null && s.lineTurnId === turnId,
        signals: { offerAfterReject: this.offerAfterReject(events, seat, now) },
        offer: (target, cell) => offer(seat, target, cell),
      });
      if (hs.length === 0) continue;
      for (const h of hs) {
        s.sentInMatch.add(h.concept);
        this.show(s, h.concept);
        if (isLineHint(h.concept)) {
          s.lineTurnId = turnId;
          if (seat === waitsOn) budgetMs = HINT_BUDGET_MS;
        }
      }
      sends.set(seat, hs);
    }
    this.noteRejections(events, now);
    if (events.some((e) => e.type === 'TURN_STARTED' || e.type === 'MATCH_ENDED')) this.flush();
    return { sends, budgetMs };
  }

  setHints(seat: SeatId, on: boolean): void {
    const s = this.seats.get(seat);
    if (s !== undefined) s.hints = on;
  }

  /** Saves the queued rows; resolves when everything queued so far is written (or failed and reported). */
  flush(): Promise<void> {
    if (this.store === null || this.dirty.size === 0) return this.saving;
    const rows = [...this.dirty.values()];
    this.dirty.clear();
    const store = this.store;
    this.saving = this.saving.then(() => store.save(rows)).catch((e: unknown) => this.onError(e));
    return this.saving;
  }

  private learn(s: SeatLedger, c: LedgerConcept): void {
    const e = s.ledger[c];
    if (e?.done === true) return;
    this.set(s, c, { shown: e?.shown ?? 0, done: true });
  }

  private show(s: SeatLedger, c: LedgerConcept): void {
    this.set(s, c, afterShown(s.ledger[c], c));
  }

  private set(s: SeatLedger, c: LedgerConcept, entry: { shown: number; done: boolean }): void {
    s.ledger = { ...s.ledger, [c]: entry };
    const userId = s.seat.userId;
    if (userId !== null) this.dirty.set(`${userId}:${c}`, { userId, concept: c, ...entry });
  }

  /** The negotiator offers again to a seat that rejected it within the cooldown others must wait (L14). */
  private offerAfterReject(events: readonly DomainEvent[], seat: SeatId, now: number): boolean {
    return events.some((e) => {
      if (e.type !== 'TRADE_OFFERED' || e.payload.from !== seat) return false;
      const at = this.rejectedAt.get(`${e.payload.from}>${e.payload.to}`);
      return at !== undefined && now - at < this.cooldownMs;
    });
  }

  private noteRejections(events: readonly DomainEvent[], now: number): void {
    for (const e of events)
      if (e.type === 'TRADE_REJECTED')
        this.rejectedAt.set(`${e.payload.from}>${e.payload.to}`, now);
  }
}

/** The seat whose decision the match waits for next: a card choice, a debtor, else the turn seat. */
function waitingSeat(s: MatchState): SeatId | null {
  if (s.cardChoice !== null) return s.cardChoice.seat;
  const top = s.interrupts.at(-1);
  if (top !== undefined) return top.kind === 'auction' ? null : top.debtor;
  return s.turn?.seat ?? null;
}

function mergeLedgers(a: Ledger, b: Ledger): Ledger {
  const out: Record<string, { shown: number; done: boolean }> = {};
  for (const [c, e] of [...Object.entries(a), ...Object.entries(b)]) {
    if (e === undefined) continue;
    const prev = out[c];
    out[c] = {
      shown: Math.max(prev?.shown ?? 0, e.shown),
      done: (prev?.done ?? false) || e.done,
    };
  }
  return out as Ledger;
}
