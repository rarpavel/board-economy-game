/**
 * Room-owned timers (engine-draft v9 §0, §5; spec v9 §5–§6, §12 D122, §16 D85; D44, D45, D111, D113, D154, D236,
 * D237). The engine knows no time: the room decides when a step, an auction, a debt, a role pick or a trade offer
 * has run out and journals the system action. Pure model with an injected `now` (ms), so tests drive it without
 * real time; the Colyseus room calls `sync` after every change and `due` when a deadline passes.
 *
 * Stage A scope: step 30 s, auction 10 s (+3 s per bid up to base + 10 s, the first auction of a match at least
 * `firstAuctionSec`), debt 45 s, role pick 10 s, trade TTL, and the match clock. «Запас», time bank, emergency time
 * and the 2 s auto-end come in stage B (issue #42 notes).
 */
import { ANIM, DECISION_CAP_SEC, pendingDecisions, type Rng } from '@rollisle/bots';
import type {
  DomainEvent,
  MatchState,
  OfferId,
  RoleId,
  RoomSettings,
  SeatId,
  TimeoutScope,
} from '@rollisle/engine';
import type { SystemPayload } from './match.ts';
import { shuffle } from './random.ts';

/** engine-draft §5 «+до 3 с за ставку»: a bid keeps at least this much on the auction timer, up to the cap. */
export const AUCTION_BID_EXTEND_MS = 3000;
/** D111: the auction cap = base + 10 s. */
export const AUCTION_CAP_EXTRA_MS = 10_000;

export type TimerScope = TimeoutScope | 'auction';

/** A running decision timer; `at` is absolute room time in ms. */
export interface Deadline {
  readonly scope: TimerScope;
  readonly seat: SeatId | null;
  readonly at: number;
}

interface StepTimer {
  key: string;
  scope: TimerScope;
  seat: SeatId | null;
  at: number;
}

interface AuctionTimer {
  key: string;
  at: number;
  cap: number;
  high: number | null;
}

/** D154, D236: forced animation after an action, from the server's table, before the next step timer starts. */
export function animationMs(events: readonly DomainEvent[]): number {
  let sec = 0;
  for (const e of events) {
    if (e.type === 'DICE_ROLLED') sec += ANIM.roll;
    else if (e.type === 'CARD_DRAWN' || e.type === 'GLOBAL_DRAWN') sec += ANIM.card;
    else if (e.type === 'TURN_STARTED') sec += ANIM.endTurn + ANIM.camera;
  }
  return sec * 1000;
}

export class RoomTimers {
  private step: StepTimer | null = null;
  /** A turn or card step standing while an interrupt is on the stack (engine-draft §5), with the time it had left. */
  private paused: { timer: StepTimer; leftMs: number } | null = null;
  private auction: AuctionTimer | null = null;
  /** Auctions under a debt or another auction, by key, with the time they had left. */
  private readonly pausedAuctions = new Map<string, { timer: AuctionTimer; leftMs: number }>();
  private auctionsSeen = 0;
  /** Trade offers: time left, counted only while not paused. */
  private readonly trades = new Map<OfferId, number>();
  private animUntil = 0;
  private last: number;
  private clock = 0;
  private turnCharge = { turnId: -1, ms: 0 };
  private prev: MatchState | null = null;

  private readonly settings: RoomSettings;

  constructor(settings: RoomSettings, now: number) {
    this.settings = settings;
    this.last = now;
  }

  /** When the server-side animation window ends, ms (D154); 0 before any. */
  get animationEndsAt(): number {
    return this.animUntil;
  }

  /** Match clock, ms (К8, D45). */
  get clockMs(): number {
    return this.clock;
  }

  /**
   * Call after every change of the match (and on every timer wake) with the new state. `events` are the domain
   * events of the actions applied since the last call; they start the server-side animation window (D154).
   */
  sync(state: MatchState, now: number, events: readonly DomainEvent[] = []): void {
    this.accrue(now);
    const anim = animationMs(events);
    if (anim > 0) this.animUntil = Math.max(this.animUntil, now) + anim;
    const start = Math.max(now, this.animUntil);
    this.syncStep(state, now, start);
    this.syncAuction(state, now);
    this.syncTrades(state);
    this.prev = state;
  }

  /** The running decision timers, for clients (they end theirs ~300 ms earlier, D85). */
  deadlines(): Deadline[] {
    const out: Deadline[] = [];
    if (this.step !== null)
      out.push({ scope: this.step.scope, seat: this.step.seat, at: this.step.at });
    if (this.auction !== null) out.push({ scope: 'auction', seat: null, at: this.auction.at });
    return out;
  }

  /** Earliest time something may fall due, for the room's wake-up; null = nothing runs. */
  nextWake(state: MatchState, now: number): number | null {
    let t = Number.POSITIVE_INFINITY;
    if (this.step !== null) t = Math.min(t, this.step.at);
    if (this.auction !== null) t = Math.min(t, this.auction.at);
    for (const left of this.trades.values()) t = Math.min(t, now + Math.max(0, left));
    if (this.limitApplies(state)) {
      // The clock runs at most as fast as real time, so the limit is not reached before this.
      t = Math.min(t, now + Math.max(0, this.limitMs() - this.clock));
    }
    return Number.isFinite(t) ? t : null;
  }

  /**
   * The next system action due at `now`, or null. Call `sync` first. Each call returns one action; the room
   * applies it, syncs again and asks again.
   */
  due(state: MatchState, now: number, rng: Rng): SystemPayload | null {
    if (state.status === 'finished') return null;
    const step = this.step;
    if (step !== null && now >= step.at) {
      if (step.scope === 'rolePick') return this.resolveRoles(state, rng);
      if (step.scope !== 'auction') {
        return { type: 'SYS_TIMEOUT', scope: step.scope, turnId: state.turn?.turnId ?? -1 };
      }
    }
    if (this.auction !== null && now >= this.auction.at) return { type: 'SYS_AUCTION_CLOSE' };
    for (const [offerId, left] of this.trades) {
      if (left <= 0) return { type: 'SYS_TRADE_EXPIRE', offerId };
    }
    if (this.limitApplies(state) && this.clock >= this.limitMs()) {
      return { type: 'SYS_TIME_LIMIT_REACHED' };
    }
    return null;
  }

  private limitMs(): number {
    return this.settings.matchLimitMin * 60_000;
  }

  /** К8: the clock ends the match; never during the mini-deck reveal (D261) and only once. */
  private limitApplies(s: MatchState): boolean {
    return s.status === 'playing' && !s.lastRound && !s.roundStart;
  }

  /**
   * Match clock (К8, D45) over [last, now) by the state that held then: animations and auctions count fully
   * (except auctions of surrender and bankruptcy lots, D237); time waiting for a turn, card or debt decision counts
   * at most 12 s per turn; trades add nothing of their own; nothing counts outside `playing`.
   */
  private accrue(now: number): void {
    const dt = Math.max(0, now - this.last);
    this.last = now;
    const trades = this.trades;
    const s = this.prev;
    if (s === null || dt === 0) return;
    // engine-draft §5: trade offers pause during interrupts, except the debtor's own offer during its debt
    // (its 15 s offer exists to settle that debt).
    const top = s.interrupts[s.interrupts.length - 1];
    for (const [id, left] of trades) {
      const o = s.trades[id];
      const debtorOffer = top?.kind === 'debt' && o !== undefined && o.from === top.debtor;
      if (top === undefined || debtorOffer) trades.set(id, left - dt);
    }
    if (s.status !== 'playing') return;
    if (top?.kind === 'auction') {
      if (top.reason !== 'liquidation') this.clock += dt;
      return;
    }
    const waiting = pendingDecisions(s).some((p) => p.decision.kind !== 'tradeReply');
    if (!waiting) {
      this.clock += dt;
      return;
    }
    // Animation part of the interval counts fully; the rest is decision time, capped per turn.
    const animPart = Math.max(0, Math.min(dt, this.animUntil - (now - dt)));
    this.clock += animPart;
    const turnId = s.turn?.turnId ?? -1;
    if (this.turnCharge.turnId !== turnId) this.turnCharge = { turnId, ms: 0 };
    const cap = DECISION_CAP_SEC * 1000;
    const charge = Math.min(dt - animPart, Math.max(0, cap - this.turnCharge.ms));
    this.turnCharge.ms += charge;
    this.clock += charge;
  }

  /** The one decision timer of the seat(s) the match waits for (rolePick, turn steps, card choice, debt). */
  private syncStep(s: MatchState, now: number, start: number): void {
    const next = this.stepFor(s);
    if (this.step !== null && this.step.key === next?.key) return;
    const cur = this.step;
    // A turn step interrupted by an auction or a debt stands and keeps its time left.
    if (
      cur !== null &&
      s.interrupts.length > 0 &&
      (cur.key.startsWith('turn:') || cur.key.startsWith('card:'))
    ) {
      this.paused = { timer: cur, leftMs: Math.max(0, cur.at - now) };
    }
    if (next === null) {
      this.step = null;
      return;
    }
    if (this.paused !== null && this.paused.timer.key === next.key) {
      this.step = { ...this.paused.timer, at: now + this.paused.leftMs };
      this.paused = null;
      return;
    }
    if (s.interrupts.length === 0) this.paused = null;
    const at = (next.scope === 'rolePick' || next.scope === 'debt' ? now : start) + next.ms;
    this.step = { key: next.key, scope: next.scope, seat: next.seat, at };
  }

  private stepFor(
    s: MatchState,
  ): { key: string; scope: TimerScope; seat: SeatId | null; ms: number } | null {
    const st = this.settings;
    if (s.status === 'rolePick')
      return { key: 'rolePick', scope: 'rolePick', seat: null, ms: st.rolePickSec * 1000 };
    if (s.status !== 'playing' || s.roundStart) return null;
    const top = s.interrupts[s.interrupts.length - 1];
    if (top?.kind === 'debt') {
      return {
        key: `debt:${s.interrupts.length}:${top.debtor}:${top.cause}`,
        scope: 'debt',
        seat: top.debtor,
        ms: st.debtTimerSec * 1000,
      };
    }
    // The step timer stands while any interrupt is on the stack (engine-draft §5); a new step starts after it.
    if (top !== undefined) return null;
    const t = s.turn;
    if (t === null || t.phase === 'ended') return null;
    const stepMs = st.turnTimerSec * 1000;
    if (s.cardChoice !== null) {
      return {
        key: `card:${t.turnId}:${s.cardChoice.cardId}:${t.rollsThisTurn}`,
        scope: 'cardChoice',
        seat: s.cardChoice.seat,
        ms: stepMs,
      };
    }
    // F-07: each step of the turn has its own timer.
    const jailed = s.seats[t.seat]?.jail != null;
    const key = `turn:${t.turnId}:${t.phase}:${t.rollsThisTurn}:${t.pendingExtraRoll}:${jailed}`;
    const scope: TimerScope =
      t.phase === 'awaitBuy'
        ? 'awaitBuy'
        : t.phase === 'preRoll' && jailed
          ? 'jailDecision'
          : 'turnStep';
    return { key, scope, seat: t.seat, ms: stepMs };
  }

  private syncAuction(s: MatchState, now: number): void {
    const top = s.interrupts[s.interrupts.length - 1];
    const key = top?.kind === 'auction' ? `${s.interrupts.length}:${top.cell}:${top.reason}` : null;
    const cur = this.auction;
    if (cur !== null && cur.key !== key) {
      // Covered by a new interrupt: it stands with its time left; otherwise it is over.
      const covered = s.interrupts.length > Number(cur.key.split(':')[0]);
      if (covered)
        this.pausedAuctions.set(cur.key, { timer: cur, leftMs: Math.max(0, cur.at - now) });
      this.auction = null;
    }
    for (const k of [...this.pausedAuctions.keys()]) {
      if (Number(k.split(':')[0]) > s.interrupts.length) this.pausedAuctions.delete(k);
    }
    if (s.status !== 'playing' || top?.kind !== 'auction' || key === null) {
      this.auction = null;
      return;
    }
    const high = top.high?.bid ?? null;
    if (this.auction === null) {
      const paused = this.pausedAuctions.get(key);
      if (paused !== undefined) {
        this.pausedAuctions.delete(key);
        const shift = now + paused.leftMs - paused.timer.at;
        this.auction = {
          ...paused.timer,
          at: paused.timer.at + shift,
          cap: paused.timer.cap + shift,
        };
      } else {
        this.auctionsSeen += 1;
        const baseSec =
          this.auctionsSeen === 1
            ? Math.max(this.settings.auctionSec, this.settings.firstAuctionSec)
            : this.settings.auctionSec;
        const at = now + baseSec * 1000;
        this.auction = { key, at, cap: at + AUCTION_CAP_EXTRA_MS, high };
        return;
      }
    }
    if (high !== this.auction.high) {
      this.auction.high = high;
      this.auction.at = Math.min(
        this.auction.cap,
        Math.max(this.auction.at, now + AUCTION_BID_EXTEND_MS),
      );
    }
  }

  private syncTrades(s: MatchState): void {
    for (const id of [...this.trades.keys()])
      if (s.trades[id] === undefined) this.trades.delete(id);
    for (const o of Object.values(s.trades)) {
      if (!this.trades.has(o.id)) this.trades.set(o.id, o.ttlMs);
    }
  }

  /** D44, D259: a seat that did not pick gets one of its two offers at random. */
  private resolveRoles(s: MatchState, rng: Rng): SystemPayload {
    const randomPicks: Partial<Record<SeatId, RoleId>> = {};
    const rp = s.rolePick;
    for (const seat of s.seats) {
      const offer = rp?.offers[seat.seat];
      const pick = rp?.picks[seat.seat];
      if (offer !== undefined && (pick === undefined || pick === null)) {
        randomPicks[seat.seat] = offer[rng.int(2)] as RoleId;
      }
    }
    return {
      type: 'SYS_ROLE_RESOLVE',
      randomPicks,
      freeOrder: shuffle(rng, Object.keys(s.config.roles) as RoleId[]),
    };
  }
}
