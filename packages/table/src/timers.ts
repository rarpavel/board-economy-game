/**
 * Room-owned timers (engine-draft v9 §0, §5; spec v9 §5–§6, §12 D122, §16 D85; D44, D45, D111, D113, D154, D236,
 * D237). The engine knows no time: the room decides when a step, an auction, a debt, a role pick or a trade offer
 * has run out and journals the system action. Pure model with an injected `now` (ms), so tests drive it without
 * real time; the Colyseus room calls `sync` after every change and `due` when a deadline passes.
 *
 * Stage A: step 30 s, auction 10 s (+3 s per bid up to base + 10 s, the first auction of a match at least
 * `firstAuctionSec`), debt 45 s, role pick 10 s, trade TTL, and the match clock.
 *
 * Stage B (#66) with a `RoomTiming`: «Запас» = reserve + bank per seat (D179, D261); the first 12 s of decision time
 * in a turn are free, the rest comes from «Запас» (D221, D252), so a step that ran out goes on while «Запас» lasts;
 * once it is 0 the rest of the turn has `postZapasMs` (D219, D253), then every step of that turn times out at once;
 * debt, auctions, role pick and trades never spend it (D222). The 2 s auto-end after the roll (D114, D155), the
 * emergency limit at 2.5 × the match limit in real time (D220, D250), «Без таймерів» (Р6-К5) and the disconnect
 * freeze hook for #67. Without a `RoomTiming` the room keeps the stage A model (a step times out when it runs out).
 */
import { ANIM, DECISION_CAP_SEC, pendingDecisions, type Rng } from '@rollisle/bots';
import { reduce } from '@rollisle/engine';
import type {
  DomainEvent,
  MatchState,
  OfferId,
  RoleId,
  RoomSettings,
  SeatId,
  TimeoutScope,
} from '@rollisle/engine';
import { freeRoleOrder, type SystemPayload } from './match.ts';

/** engine-draft §5 «+до 3 с за ставку»: a bid keeps at least this much on the auction timer, up to the cap. */
export const AUCTION_BID_EXTEND_MS = 3000;
/** D111: the auction cap = base + 10 s. */
export const AUCTION_CAP_EXTRA_MS = 10_000;

export type TimerScope = TimeoutScope | 'auction';

/** D219, D250: the turn budget once «Запас» is 0; 24 s in «Навчальний» and «Спокійний темп» (D178). */
export const POST_ZAPAS_MS = 12_000;
/** D114, D40: the turn ends by itself this long after the roll's animation when the player has nothing to do. */
export const AUTO_END_MS = 2_000;
/** «Запас» below this gets the `ui.banner.bankLow` banner (#66); the room re-sends the timers when it crosses. */
export const ZAPAS_LOW_MS = 60_000;
/** D220: the emergency limit, in match limits of real time. */
export const EMERGENCY_LIMITS = 2.5;

/**
 * Room-only timing values (#66), built by `matchSetup` from the host settings. They are not part of
 * `SYS_START.settings`, so golden replays stay as they are.
 */
export interface RoomTiming {
  /** Host «резерв», 0–180 s (D27); 120 s in «Навчальний темп» (Р4-К3). */
  readonly reserveMs: number;
  /** floor(limit ÷ (2 × players)), ×2 in «Навчальний» or «Спокійний темп» (D178, D179). */
  readonly bankMs: number;
  /** Turn budget once «Запас» is 0 (D219, D253); 12 s in every tempo after the emergency limit (D250). */
  readonly postZapasMs: number;
  readonly learning: boolean;
  readonly calm: boolean;
  /** «Без таймерів» (Р6-К5, D224): no step, «Запас», debt, card or jail timeouts, no emergency limit. */
  readonly noTimers: boolean;
  /** D224 personal ×2 (#106): seats with a double step and a double reserve from the start. */
  readonly personalSlow: readonly SeatId[];
  /**
   * D224: the step and the reserve of a personal ×2 seat, ms: twice the values without a tempo, or the tempo's own
   * value when it is larger (a slow tempo is not multiplied again). Absent = twice the room's values.
   */
  readonly slowStepMs?: number;
  readonly slowReserveMs?: number;
  /**
   * Spec §25 З1000: several people play on one device («Без таймерів» with more than one person). Nothing runs out on a
   * person: an auction waits while one of them can still bid, an offer to one of them does not expire. The match clock
   * counts their decisions as with timers, at most 12 s a turn, or a match of people alone would never end by time.
   */
  readonly together?: boolean;
}

/** Time per turn of the seat whose turn it is (D221, D219, D253). */
interface TurnZapas {
  readonly turnId: number;
  readonly seat: SeatId;
  /** What is left of the free 12 s. */
  freeLeft: number;
  /** What is left of the turn budget once «Запас» ran out; null while «Запас» lasts. */
  budgetLeft: number | null;
}

/** A running decision timer; `at` is absolute room time in ms. */
export interface Deadline {
  readonly scope: TimerScope;
  readonly seat: SeatId | null;
  readonly at: number;
  /** D114: the 2 s auto-end, not a decision's time running out (round 2 fix H16). */
  readonly auto?: true;
}

interface StepTimer {
  key: string;
  scope: TimerScope;
  seat: SeatId | null;
  at: number;
  /** D114: the 2 s auto-end after the roll; `at` is when it ends the turn. */
  auto?: boolean;
}

const TURN_SCOPES: readonly TimerScope[] = ['turnStep', 'jailDecision', 'awaitBuy', 'cardChoice'];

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

/**
 * D265 (re-audit r3 UI 3 H1): how long the clients play a bot's events, ms. Others' turns play at ×0.7 (client
 * `OTHERS_FACTOR`): dice 900 + at most 1 500 of hops + 260 landing ≈ 1,9 s; a change of turn ≈ 0,6 s. A bot's delay
 * (D133) counts from the end of this window, not from the D236 window, which still starts human timers and the
 * auto-end (D114). Cards keep their D236 time: a person reads them.
 */
const BOT_ANIM_MS = { roll: 2000, card: ANIM.card * 1000, turnStart: 700 } as const;

/** D265: the clients' playback of `events` when a bot acts next, ms. */
export function botAnimationMs(events: readonly DomainEvent[]): number {
  let ms = 0;
  for (const e of events) {
    if (e.type === 'DICE_ROLLED') ms += BOT_ANIM_MS.roll;
    else if (e.type === 'CARD_DRAWN' || e.type === 'GLOBAL_DRAWN') ms += BOT_ANIM_MS.card;
    else if (e.type === 'TURN_STARTED') ms += BOT_ANIM_MS.turnStart;
  }
  return ms;
}

/**
 * D267 ✎ З448 (island audit r6 motion L3, postponed E08): how long the player's own client plays the roll before the
 * auto-end (D114) counts its 2 s, so «Хід завершується» runs 2 s from the token's landing. These are the client's
 * «Звичайні» numbers (client motion/timing.ts `TIMING.normal.dice`, `hopTotal`, `LANDING_MS`, `LEAP_MS.normal`; the
 * client cannot be imported here): the dice, then the walk of the MOVED that follows them, then the landing squash,
 * then the coins of a rent paid on that cell.
 * A fixed 3 s window (the old D267) gave 2,4–3,8 s from the landing. Cards keep their D236 time (a person reads them);
 * human decision timers stay on D236.
 */
const OWN_ANIM_MS = {
  dice: 900,
  landing: 260,
  /** Coins between two players (rent where the token landed), the client's `TIMING.normal.rent`. */
  rent: 700,
  /** The third double: the token leaps to «Затримка». */
  jailLeap: 650,
  card: ANIM.card * 1000,
  turnStart: (ANIM.endTurn + ANIM.camera) * 1000,
} as const;

/** The client's walk of `steps` cells at «Звичайні»: 350 + 110·n within 500–1500 ms (motion prototype v3.1). */
function ownWalkMs(steps: number): number {
  return Math.min(1500, Math.max(500, 350 + 110 * Math.abs(steps)));
}

/** D267: the own client's playback of `events`, ms; the auto-end counts its 2 s from the end of it. */
export function ownAnimationMs(events: readonly DomainEvent[]): number {
  let ms = 0;
  // The dice were thrown and their move has not come yet (a release or a jail fine can stand between, rules/turn.ts).
  let rolled = false;
  for (const e of events) {
    if (e.type === 'DICE_ROLLED') {
      ms += OWN_ANIM_MS.dice;
      rolled = true;
    } else if (e.type === 'MOVED' && rolled) {
      // A walk by the dice; a move made by a card is a leap inside the card's own time (CARD_DRAWN).
      ms += ownWalkMs(e.payload.steps) + OWN_ANIM_MS.landing;
      rolled = false;
    } else if (e.type === 'MONEY' && e.payload.from !== null && e.payload.to !== null) {
      // Rent on the landing cell: the coins fly before the turn may end (client motion/durations.ts `MONEY`).
      ms += OWN_ANIM_MS.rent;
    } else if (e.type === 'JAILED' && rolled) {
      ms += OWN_ANIM_MS.jailLeap;
      rolled = false;
    } else if (e.type === 'CARD_DRAWN' || e.type === 'GLOBAL_DRAWN') {
      ms += OWN_ANIM_MS.card;
      rolled = false;
    } else if (e.type === 'TURN_STARTED') {
      ms += OWN_ANIM_MS.turnStart;
      rolled = false;
    }
  }
  return ms;
}

/** What RoomTimers keeps across a restart (#63, #64): no absolute deadlines. */
export interface TimersSnapshot {
  readonly clockMs: number;
  readonly auctionsSeen: number;
  /** Trade offers and their time left, ms. */
  readonly trades: readonly (readonly [OfferId, number])[];
  readonly turnCharge: { readonly turnId: number; readonly ms: number };
  /** «Запас» per seat, ms (#66); empty = not dealt yet (refilled at the next sync). */
  readonly zapas?: readonly number[];
  /** The running turn's free time and post-«Запас» budget (#66). */
  readonly turnZapas?: {
    readonly turnId: number;
    readonly seat: number;
    readonly freeLeft: number;
    readonly budgetLeft: number | null;
  } | null;
  /** Real decision time of the match, ms, for the emergency limit (D261). */
  readonly realMs?: number;
  readonly emergencySeen?: boolean;
  /** #99 D65: seats of «Покликати друга» friends and the turn ids of their doubled turns so far. */
  readonly friendTurns?: readonly (readonly [number, readonly number[]])[];
  /** D209, D224: seats that asked for personal ×2 timers during the match (#106). */
  readonly slow?: readonly number[];
  /** Spec §25 З101: «Без таймерів» ended when a friend was called in; the ordinary timers run. */
  readonly timersOn?: boolean;
}

/** D65: a «Покликати друга» friend has a double step timer for this many own turns. */
export const FRIEND_DOUBLE_TURNS = 2;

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
  /** D265: the end of the clients' playback, from which a bot's delay counts. */
  private botAnimUntil = 0;
  /** D267: the end of the own client's playback, from which the auto-end (D114) counts. */
  private ownAnimUntil = 0;
  private last: number;
  private clock = 0;
  private turnCharge = { turnId: -1, ms: 0 };
  private prev: MatchState | null = null;

  private readonly settings: RoomSettings;
  /** Not readonly for one change only: «Без таймерів» ends when a friend is called in (`timersOn`, spec §25 З101). */
  private timing: RoomTiming | null;
  private timersCameOn = false;
  /** «Запас» per seat, ms; filled at the first sync with seats. */
  private zapas: number[] = [];
  private turnZapas: TurnZapas | null = null;
  /** «Без таймерів»: the people's seats; time waiting only for them is not on the match clock (Р6-К5, #68). */
  private people = new Set<SeatId>();
  /** Seats whose «Запас» and debt timer stand while their disconnect budget lasts (#67). */
  private readonly frozen = new Set<SeatId>();
  /** Real time since the start, without pauses (D220). */
  private realMs = 0;
  private emergencySeen = false;
  private silent = false;
  /** #68 «Пауза в соло»: the match stands, nothing is charged. */
  private standing = false;
  /** З1000: the turn that `holdAutoEnd` keeps open. */
  private autoEndHeld: number | null = null;
  private noActionsAt: { seq: number; value: boolean } | null = null;
  /** #99 D65: per friend seat, the own turns counted so far (turn ids); doubled while fewer than 2 or one of them. */
  private readonly friendTurns = new Map<SeatId, number[]>();
  /** D209, D224: seats that asked for personal ×2 timers during the match (#106); sticky. */
  private readonly slowSeats = new Set<SeatId>();

  /** `timing` null = the stage A model without «Запас» (tools and stage A tests). */
  constructor(settings: RoomSettings, now: number, timing: RoomTiming | null = null) {
    this.settings = settings;
    this.timing = timing;
    this.last = now;
  }

  /** «Без таймерів» (Р6-К5, D224) is on. */
  get noTimers(): boolean {
    return this.timing?.noTimers === true;
  }

  /**
   * Spec §25 З101 (D361, code audit r2 M1): «Без таймерів» is a solo setting (Р6-К5); a friend called in (#99) ends
   * it, or an idle friend with an open tab would hold the match forever. From `now` the room's ordinary timers run:
   * «Запас» is dealt in full at the next sync, decision timers start with their full duration and the D220 emergency
   * limit counts real time from here. Kept in the snapshot.
   */
  timersOn(now: number): void {
    const t = this.timing;
    if (t === null || !t.noTimers) return;
    this.accrue(now);
    this.timing = { ...t, noTimers: false };
    this.timersCameOn = true;
    // The D220 emergency limit counts from here: real time without timers is no table holding the match up.
    this.realMs = 0;
    this.restartDecisions(now);
  }

  /** «Запас» left per seat, ms (D179), for the `timers` message; empty without a `RoomTiming`. */
  zapasLeft(): { seat: SeatId; msLeft: number }[] {
    return this.zapas.map((ms, seat) => ({ seat: seat as SeatId, msLeft: Math.floor(ms) }));
  }

  /**
   * Scenario audit group 3 H3: the seat whose «Запас» runs down now, and in how many ms from `now` it starts (the free
   * time and the animation window first; negative = it began that long ago). `zapasLeft` holds the pool as of then.
   * null = nobody's runs (no timers, a pause, an interrupt, a frozen seat, or the turn budget after «Запас»).
   */
  zapasRun(now: number): { seat: SeatId; inMs: number } | null {
    const s = this.prev;
    const z = this.turnZapas;
    if (this.standing || this.timing === null || this.timing.noTimers || s === null || z === null)
      return null;
    if (this.deciding(s) === null || this.frozen.has(z.seat) || z.budgetLeft !== null) return null;
    if ((this.zapas[z.seat] ?? 0) <= 0) return null;
    return {
      seat: z.seat,
      inMs: Math.floor(Math.max(this.last, this.animUntil) + z.freeLeft - now),
    };
  }

  /** The turn budget after «Запас» (D219), ms; null while «Запас» lasts or outside a turn. */
  get turnBudgetMsLeft(): number | null {
    return this.turnZapas?.budgetLeft ?? null;
  }

  /** The full turn budget after «Запас» now (D219, D250); null without a `RoomTiming`. */
  get turnBudgetMs(): number | null {
    return this.timing === null ? null : this.postMs();
  }

  /** Real time of the match without pauses, ms (D220). */
  get realTimeMs(): number {
    return this.realMs;
  }

  /**
   * True when the last action `due` returned was the 2 s auto-end (D114): no timeout notice, and it does not count
   * as a turn timeout for bot substitution (#67) or XP (D263).
   */
  get lastDueSilent(): boolean {
    return this.silent;
  }

  /** #67 hook: a dropped seat's «Запас» and debt timer stand while its disconnect budget lasts. */
  freezeZapas(seat: SeatId, on: boolean): void {
    if (on) this.frozen.add(seat);
    else this.frozen.delete(seat);
  }

  /** D224: the reserve of a personal ×2 seat, ms. */
  private slowReserveMs(): number {
    const timing = this.timing;
    if (timing === null) return 0;
    return timing.slowReserveMs ?? timing.reserveMs * 2;
  }

  /** D209, D224: the seat has personal ×2 timers (from the room's timing or asked for during the match). */
  personalSlow(seat: SeatId): boolean {
    return this.timing?.personalSlow.includes(seat) === true || this.slowSeats.has(seat);
  }

  /**
   * D209, D224 (spec 106 decision 6): the seat plays with a screen reader or «План». From its next step the step
   * timer is doubled, and its reserve is doubled once: a «Запас» already dealt grows by the reserve (not after the
   * emergency limit, D250). The bank does not change; a slow tempo is not multiplied again (the larger value).
   * False when the seat already had it.
   */
  markSlow(seat: SeatId): boolean {
    if (this.personalSlow(seat)) return false;
    const pick = this.rolePickMs();
    this.slowSeats.add(seat);
    // З122: a role pick already running gets the extra time too (the ask comes once the match has started).
    const step = this.step;
    if (step !== null && step.scope === 'rolePick')
      this.step = { ...step, at: step.at + this.rolePickMs() - pick };
    const timing = this.timing;
    if (timing !== null && !timing.noTimers && !this.emergencySeen && seat < this.zapas.length)
      this.zapas[seat] = (this.zapas[seat] ?? 0) + this.slowReserveMs() - timing.reserveMs;
    return true;
  }

  /**
   * #99 D65: a «Покликати друга» friend took `seat`: for its first 2 own turns (the one running now included when it
   * is the seat's turn) the step timer is doubled and so is the turn's free decision time (12 → 24 s), the time a
   * step runs before it takes from «Запас». The bank itself does not change (spec §3: «D65 діє в межах кроку»). A step
   * already running keeps its deadline.
   */
  doubleSteps(seat: SeatId): void {
    if (this.friendTurns.has(seat)) return;
    this.friendTurns.set(seat, []);
    // Taken during its own turn: that turn counts as the first, its free time grows by the 12 s now.
    const z = this.turnZapas;
    if (z !== null && z.seat === seat && z.budgetLeft === null) {
      z.freeLeft += DECISION_CAP_SEC * 1000;
      this.friendTurns.set(seat, [z.turnId]);
    }
  }

  /** One of a friend's first 2 own turns (D65). */
  private friendTurn(seat: SeatId, turnId: number): boolean {
    return this.friendTurns.get(seat)?.includes(turnId) === true;
  }

  /**
   * The role pick, ms: one timer for the table, doubled while any seat has personal ×2 (scenario audit r3 group 7 M-5,
   * spec §25 З122). Unlike the step (D224) it doubles in a slow tempo too: «Навчальний» gives 20 s, which a screen
   * reader needs to read out the offered roles once.
   */
  private rolePickMs(): number {
    const plain = this.settings.rolePickSec * 1000;
    const slow = this.slowSeats.size > 0 || (this.timing?.personalSlow.length ?? 0) > 0;
    return slow ? plain * 2 : plain;
  }

  /** The seat's step timer now, ms: personal ×2 (D224), doubled on a friend's first 2 turns (D65), or plain. */
  private stepMsOf(s: MatchState, seat: SeatId): number {
    const plain = this.settings.turnTimerSec * 1000;
    const friend =
      s.turn?.seat === seat && this.friendTurn(seat, s.turn.turnId) ? plain * 2 : plain;
    if (!this.personalSlow(seat)) return friend;
    return Math.max(friend, this.timing?.slowStepMs ?? plain * 2);
  }

  /** Counts a friend's own turn when it starts (D65). */
  private countFriendTurn(s: MatchState): void {
    const t = s.turn;
    if (t === null) return;
    const turns = this.friendTurns.get(t.seat);
    if (turns === undefined || turns.includes(t.turnId) || turns.length >= FRIEND_DOUBLE_TURNS)
      return;
    turns.push(t.turnId);
  }

  /**
   * «Без таймерів» (Р6-К5, D224, #68 rule 2): the clock counts only bot turns and animations, so time waiting only for
   * these seats adds nothing. No effect with timers on.
   */
  setPeople(seats: readonly SeatId[]): void {
    this.people = new Set(seats);
  }

  /** When the server-side animation window ends, ms (D154); 0 before any. */
  get animationEndsAt(): number {
    return this.animUntil;
  }

  /** D267: when the acting player's client has played the last events, ms; the auto-end (D114) counts from here. */
  get autoEndFrom(): number {
    return this.ownAnimUntil;
  }

  /** D265: when the clients have played the last events, ms; a bot's delay (D133) counts from here. */
  get botsMayActAt(): number {
    return this.botAnimUntil;
  }

  /** Match clock, ms (К8, D45). */
  get clockMs(): number {
    return this.clock;
  }

  /**
   * Call after every change of the match (and on every timer wake) with the new state. `events` are the domain
   * events of the actions applied since the last call; they start the server-side animation window (D154).
   * `holdMs`: the hint budget (#96, D154), added to that window so the next decision timer starts after it.
   * `ownAction`: the events come from an action of the seat whose turn it is (D267 ✎, re-audit r5 UI 3 M1); that
   * player has already moved past what was showing, so its auto-end window starts now, not after the earlier windows.
   */
  sync(
    state: MatchState,
    now: number,
    events: readonly DomainEvent[] = [],
    holdMs = 0,
    ownAction = false,
  ): void {
    this.accrue(now);
    const anim = animationMs(events) + holdMs;
    if (anim > 0) {
      // D265: new events start playing once the clients have played the earlier ones. A bot may act before the D236
      // window ends, so that window is not chained onto the old one (it would grow by ~2 s every bot turn).
      const from = Math.max(now, this.botAnimUntil);
      this.animUntil = Math.max(this.animUntil, from + anim);
      this.botAnimUntil = from + botAnimationMs(events) + holdMs;
      this.ownAnimUntil = ownAction
        ? now + ownAnimationMs(events) + holdMs
        : Math.max(this.ownAnimUntil, from + ownAnimationMs(events) + holdMs);
    } else if (ownAction) {
      // An action with nothing to play (a purchase without a hint): the 2 s auto-end counts from it.
      this.ownAnimUntil = now;
    }
    const start = Math.max(now, this.animUntil);
    this.countFriendTurn(state);
    this.syncZapas(state);
    this.syncStep(state, now, start);
    this.syncAuction(state, now);
    this.syncTrades(state);
    this.prev = state;
  }

  /** The running decision timers, for clients (they end theirs ~300 ms earlier, D85). */
  deadlines(): Deadline[] {
    const out: Deadline[] = [];
    if (this.standing) return out;
    if (this.step !== null) {
      const st = this.step;
      // With «Запас» a turn step shows its own 30 s while they last and fit, then when the turn really runs out.
      const at =
        this.timing === null || st.auto === true || !TURN_SCOPES.includes(st.scope)
          ? st.at
          : this.exhaustAt(this.last);
      const timed = this.timing !== null && st.auto !== true && TURN_SCOPES.includes(st.scope);
      // A frozen seat (#67) has no deadline that could fire.
      if (!timed || at !== null) {
        out.push({
          scope: st.scope,
          seat: st.seat,
          at: at === null ? st.at : st.at > this.last && st.at <= at ? st.at : at,
          ...(st.auto === true ? { auto: true as const } : {}),
        });
      }
    }
    if (this.auction !== null) out.push({ scope: 'auction', seat: null, at: this.auction.at });
    return out;
  }

  /** Earliest time something may fall due, for the room's wake-up; null = nothing runs. */
  nextWake(state: MatchState, now: number): number | null {
    if (this.standing) return null;
    let t = Number.POSITIVE_INFINITY;
    if (this.step !== null) {
      const turnStep =
        this.timing !== null && this.step.auto !== true && TURN_SCOPES.includes(this.step.scope);
      // A turn step with «Запас» falls due when the turn runs out, not when its 30 s do.
      if (!turnStep) t = Math.min(t, this.step.at);
      else {
        t = Math.min(t, this.exhaustAt(now) ?? Number.POSITIVE_INFINITY);
        for (const m of this.milestones(now)) t = Math.min(t, m);
      }
    }
    if (this.emergencyApplies(state)) {
      t = Math.min(t, now + Math.max(0, this.emergencyMs() - this.realMs));
    }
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
    this.silent = false;
    if (state.status === 'finished' || this.standing) return null;
    const step = this.step;
    const turnId = state.turn?.turnId ?? -1;
    if (step !== null && this.timing !== null && TURN_SCOPES.includes(step.scope)) {
      if (step.auto === true && now >= step.at) {
        this.silent = true;
        return { type: 'SYS_TIMEOUT', scope: 'turnStep', turnId };
      }
      const out = this.exhaustAt(now);
      if (step.auto !== true && out !== null && now >= out) {
        return { type: 'SYS_TIMEOUT', scope: step.scope as TimeoutScope, turnId };
      }
    } else if (step !== null && now >= step.at) {
      if (step.scope === 'rolePick') return this.resolveRoles(state, rng);
      if (step.scope !== 'auction') return { type: 'SYS_TIMEOUT', scope: step.scope, turnId };
    }
    if (this.auction !== null && now >= this.auction.at) return { type: 'SYS_AUCTION_CLOSE' };
    for (const [offerId, left] of this.trades) {
      if (left <= 0) return { type: 'SYS_TRADE_EXPIRE', offerId };
    }
    if (this.limitApplies(state) && this.clock >= this.limitMs()) {
      return { type: 'SYS_TIME_LIMIT_REACHED' };
    }
    if (this.emergencyApplies(state) && this.realMs >= this.emergencyMs()) {
      return { type: 'SYS_EMERGENCY_TIME' };
    }
    return null;
  }

  /**
   * Moments clients must hear about though nothing falls due (#66): the step's own 30 s end (the ring switches to the
   * turn's real end), «Запас» under a minute (`ui.banner.bankLow`) and at 0 (`ui.banner.spareOut`). The room wakes
   * then and sends the timers again.
   */
  private milestones(now: number): number[] {
    const z = this.turnZapas;
    const out: number[] = [];
    if (this.step !== null && this.step.at > now) out.push(this.step.at);
    if (this.exhaustAt(now) === null || z === null || z.budgetLeft !== null) return out;
    const start = Math.max(now, this.animUntil) + z.freeLeft;
    const pool = this.zapas[z.seat] ?? 0;
    if (pool > ZAPAS_LOW_MS) out.push(start + pool - ZAPAS_LOW_MS);
    out.push(start + pool);
    return out.filter((m) => m > now);
  }

  /** D220: once, in a timed match that is still playing. */
  private emergencyApplies(s: MatchState): boolean {
    return this.timing !== null && !this.timing.noTimers && s.status === 'playing' && !s.emergency;
  }

  private emergencyMs(): number {
    return EMERGENCY_LIMITS * this.limitMs();
  }

  /** D219, D250: the turn budget once «Запас» is 0. */
  private postMs(): number {
    const t = this.timing;
    if (t === null) return POST_ZAPAS_MS;
    return this.emergencySeen ? POST_ZAPAS_MS : t.postZapasMs;
  }

  /** The seat whose turn decision the match waits for now (D252), or null (interrupts, reveal, auto-end). */
  private deciding(s: MatchState): SeatId | null {
    const z = this.turnZapas;
    const t = s.turn;
    if (z === null || t === null || t.turnId !== z.turnId || t.phase === 'ended') return null;
    if (s.status !== 'playing' || s.roundStart || s.interrupts.length > 0) return null;
    if (this.step?.auto === true) return null;
    const seat = s.cardChoice?.seat ?? t.seat;
    return seat === z.seat ? seat : null;
  }

  /**
   * When the current turn runs out of time (D221, D219, D253): the free 12 s, then «Запас», then the turn budget,
   * all counted as decision time after the animation window. null = nothing to run out (interrupt, no timers, frozen).
   */
  private exhaustAt(now: number): number | null {
    const s = this.prev;
    const z = this.turnZapas;
    if (this.timing === null || this.timing.noTimers || s === null || z === null) return null;
    if (this.deciding(s) === null || this.frozen.has(z.seat)) return null;
    const rest = z.freeLeft + (z.budgetLeft ?? (this.zapas[z.seat] ?? 0) + this.postMs());
    return Math.max(now, this.animUntil) + rest;
  }

  /** Decision time of the turn seat: free 12 s first, then «Запас», then the turn budget (D221, D253). */
  private charge(ms: number): void {
    const z = this.turnZapas;
    if (z === null || ms <= 0) return;
    let rest = ms;
    const free = Math.min(rest, z.freeLeft);
    z.freeLeft -= free;
    rest -= free;
    if (z.budgetLeft === null) {
      const pool = this.zapas[z.seat] ?? 0;
      const used = Math.min(rest, pool);
      this.zapas[z.seat] = pool - used;
      rest -= used;
      if (pool - used <= 0 && rest > 0) z.budgetLeft = this.postMs();
    }
    if (z.budgetLeft !== null) z.budgetLeft = Math.max(0, z.budgetLeft - rest);
  }

  /** Pools at the start, a new turn's free 12 s or budget, and the emergency limit (D219, D220, D261). */
  private syncZapas(s: MatchState): void {
    const timing = this.timing;
    if (timing === null || timing.noTimers) return;
    if (this.zapas.length === 0 && s.seats.length > 0) {
      this.zapas = s.seats.map(
        (x) =>
          (this.personalSlow(x.seat) ? this.slowReserveMs() : timing.reserveMs) + timing.bankMs,
      );
    }
    if (s.emergency && !this.emergencySeen) {
      this.emergencySeen = true;
      this.zapas.fill(0);
      // D253, D250: the running turn gets at most 12 s from this moment, also from a 24 s budget.
      const z = this.turnZapas;
      if (z !== null) {
        z.freeLeft = 0;
        z.budgetLeft = Math.min(z.budgetLeft ?? POST_ZAPAS_MS, POST_ZAPAS_MS);
      }
    }
    const t = s.turn;
    if (t !== null && t.turnId !== this.turnZapas?.turnId) {
      // D219: a turn that starts with «Запас» = 0 has the turn budget for all of it, the free 12 s included.
      const empty = (this.zapas[t.seat] ?? 0) <= 0;
      this.turnZapas = {
        turnId: t.turnId,
        seat: t.seat,
        // D65: a friend's first 2 turns have double free time (the step), the bank is not touched.
        freeLeft: empty ? 0 : DECISION_CAP_SEC * 1000 * (this.friendTurn(t.seat, t.turnId) ? 2 : 1),
        budgetLeft: empty ? this.postMs() : null,
      };
    }
  }

  /**
   * D114, D155: after the roll, a player who can neither build nor redeem and has no «Ярмарок» discount has no
   * actions; the room ends the turn 2 s after the animation.
   */
  private noActions(s: MatchState): boolean {
    const t = s.turn;
    if (t === null || t.phase !== 'postRoll' || t.pendingExtraRoll || s.cardChoice !== null)
      return false;
    const seat = s.seats[t.seat];
    // Re-audit r3 UI 3 M2: the «Ярмарок» discount alone is no action; the turn waits only if something can be built.
    if (seat === undefined) return false;
    if (this.noActionsAt?.seq === s.seq) return this.noActionsAt.value;
    const by = t.seat;
    const seq = s.seq + 1;
    const value = !s.cells.some(
      (c) =>
        c.owner === by &&
        (reduce(s, { type: 'BUILD', cell: c.index, seq, by }).ok ||
          reduce(s, { type: 'REDEEM', cell: c.index, seq, by }).ok),
    );
    this.noActionsAt = { seq: s.seq, value };
    return value;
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
    if (this.standing) return;
    const trades = this.trades;
    const s = this.prev;
    if (s === null || dt === 0) return;
    if (s.status !== 'finished') this.realMs += dt;
    // #67: a frozen debtor's debt timer stands.
    if (this.step?.scope === 'debt' && this.step.seat !== null && this.frozen.has(this.step.seat)) {
      this.step.at += dt;
    }
    if (this.timing !== null && !this.timing.noTimers) {
      const seat = this.deciding(s);
      if (seat !== null && !this.frozen.has(seat)) {
        this.charge(dt - Math.max(0, Math.min(dt, this.animUntil - (now - dt))));
      }
    }
    // engine-draft §5: trade offers pause during interrupts, except the debtor's own offer during its debt
    // (its 15 s offer exists to settle that debt).
    const top = s.interrupts[s.interrupts.length - 1];
    for (const [id, left] of trades) {
      const o = s.trades[id];
      const debtorOffer = top?.kind === 'debt' && o !== undefined && o.from === top.debtor;
      if (this.together && o !== undefined && this.people.has(o.to)) continue;
      if (top === undefined || debtorOffer) trades.set(id, left - dt);
    }
    if (s.status !== 'playing') return;
    if (top?.kind === 'auction') {
      if (this.personMayBid(s)) return;
      if (top.reason !== 'liquidation') this.clock += dt;
      return;
    }
    const waitingFor = pendingDecisions(s).filter((p) => p.decision.kind !== 'tradeReply');
    if (waitingFor.length === 0) {
      this.clock += dt;
      return;
    }
    // Animation part of the interval counts fully; the rest is decision time, capped per turn.
    const animPart = Math.max(0, Math.min(dt, this.animUntil - (now - dt)));
    this.clock += animPart;
    if (
      this.timing?.noTimers === true &&
      !this.together &&
      waitingFor.every((p) => this.people.has(p.seat))
    )
      return;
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
    // D267: the auto-end counts from the own client's playback, not from the D236 window.
    const from =
      next.auto === true
        ? Math.max(now, this.ownAnimUntil)
        : next.scope === 'rolePick' || next.scope === 'debt'
          ? now
          : start;
    const at = from + next.ms;
    this.step = { key: next.key, scope: next.scope, seat: next.seat, at };
    if (next.auto === true) this.step.auto = true;
  }

  private stepFor(s: MatchState): {
    key: string;
    scope: TimerScope;
    seat: SeatId | null;
    ms: number;
    auto?: boolean;
  } | null {
    const st = this.settings;
    const noTimers = this.timing?.noTimers === true;
    if (s.status === 'rolePick') {
      // «Без таймерів» (Р6-К5: the player turns off all their timers): no role timer while the person still picks
      // (round-4 audit u4 M4). Once they picked, a bot that has not keeps the timer, so the pick never hangs on a bot.
      if (noTimers && this.personPicks(s)) return null;
      return { key: 'rolePick', scope: 'rolePick', seat: null, ms: this.rolePickMs() };
    }
    if (s.status !== 'playing' || s.roundStart) return null;
    const top = s.interrupts[s.interrupts.length - 1];
    if (top?.kind === 'debt') {
      if (noTimers) return null;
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
    const stepMs = this.stepMsOf(s, t.seat);
    if (s.cardChoice !== null) {
      if (noTimers) return null;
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
    // D114: nothing to do after the roll → the turn ends 2 s after the animation (not while the turn is out of time).
    if (
      this.timing !== null &&
      this.turnZapas?.budgetLeft !== 0 &&
      this.autoEndHeld !== t.turnId &&
      this.noActions(s)
    ) {
      return { key: `${key}:auto`, scope, seat: t.seat, ms: AUTO_END_MS, auto: true };
    }
    if (noTimers) return null;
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
    if (s.status !== 'playing' || top?.kind !== 'auction' || key === null || this.personMayBid(s)) {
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

  /** Room-side clock and offer state for the match snapshot (RoomSnapshot, #63). Deadlines are not kept (D81). */
  snapshot(): TimersSnapshot {
    return {
      clockMs: Math.floor(this.clock),
      auctionsSeen: this.auctionsSeen,
      trades: [...this.trades].map(([id, ms]) => [id, Math.max(0, Math.floor(ms))] as const),
      turnCharge: { turnId: this.turnCharge.turnId, ms: Math.floor(this.turnCharge.ms) },
      zapas: this.zapas.map((ms) => Math.max(0, Math.floor(ms))),
      turnZapas:
        this.turnZapas === null
          ? null
          : {
              turnId: this.turnZapas.turnId,
              seat: this.turnZapas.seat,
              freeLeft: Math.max(0, Math.floor(this.turnZapas.freeLeft)),
              budgetLeft:
                this.turnZapas.budgetLeft === null
                  ? null
                  : Math.max(0, Math.floor(this.turnZapas.budgetLeft)),
            },
      realMs: Math.floor(this.realMs),
      emergencySeen: this.emergencySeen,
      ...(this.friendTurns.size === 0
        ? {}
        : { friendTurns: [...this.friendTurns].map(([seat, ids]) => [seat, [...ids]] as const) }),
      ...(this.slowSeats.size === 0 ? {} : { slow: [...this.slowSeats] }),
      ...(this.timersCameOn ? { timersOn: true } : {}),
    };
  }

  /**
   * Timers of a match rebuilt after a restart (#64): the clock and the offers continue from the snapshot (no
   * downtime is charged); decision timers start with their full duration at the next sync (D81).
   */
  static restore(
    settings: RoomSettings,
    now: number,
    snap: TimersSnapshot,
    timing: RoomTiming | null = null,
  ): RoomTimers {
    const t = new RoomTimers(settings, now, timing);
    t.clock = snap.clockMs;
    t.auctionsSeen = snap.auctionsSeen;
    for (const [id, ms] of snap.trades) t.trades.set(id, ms);
    t.turnCharge = { turnId: snap.turnCharge.turnId, ms: snap.turnCharge.ms };
    // #66: «Запас» continues where it was; an older snapshot without it refills at the next sync.
    t.zapas = [...(snap.zapas ?? [])];
    const z = snap.turnZapas ?? null;
    t.turnZapas = z === null ? null : { ...z, seat: z.seat as SeatId };
    t.realMs = snap.realMs ?? 0;
    t.emergencySeen = snap.emergencySeen ?? false;
    for (const [seat, ids] of snap.friendTurns ?? []) t.friendTurns.set(seat as SeatId, [...ids]);
    for (const seat of snap.slow ?? []) t.slowSeats.add(seat as SeatId);
    if (snap.timersOn === true && timing?.noTimers === true) {
      t.timing = { ...timing, noTimers: false };
      t.timersCameOn = true;
    }
    return t;
  }

  /**
   * «Пауза в соло» (#68 rule 3): while the match stands no time is charged (clock, «Запас», real time, offers) and no
   * deadline runs; when it goes on, decision timers start with their full duration (`restartDecisions`).
   */
  stand(on: boolean, now: number): void {
    if (on === this.standing) return;
    if (on) {
      this.accrue(now);
      this.standing = true;
      return;
    }
    this.standing = false;
    this.restartDecisions(now);
  }

  get standingStill(): boolean {
    return this.standing;
  }

  /**
   * After the match stood (storage pause #63, recovery #64): decision timers start again with their full duration
   * (D81, engine-draft §5) and the time since the last sync is not charged to the match clock or the offers.
   */
  restartDecisions(now: number): void {
    this.last = now;
    this.step = null;
    this.paused = null;
    this.auction = null;
    this.pausedAuctions.clear();
    this.animUntil = 0;
    this.botAnimUntil = 0;
    this.ownAnimUntil = 0;
    this.prev = null;
  }

  /**
   * The one person of a solo match (`setPeople`) still has a role to pick. Only solo: its idle prompt and pause move a
   * pick nobody makes on (D144, D196); a friend called into the match ends the solo, and the timer comes back.
   */
  private personPicks(s: MatchState): boolean {
    if (this.people.size !== 1 && !this.together) return false;
    return pendingDecisions(s).some((p) => this.people.has(p.seat));
  }

  /**
   * З1000: this turn does not end by itself (D114): its player offered a trade to another person on the device, who
   * takes their time with it, and the player may offer again after the answer.
   */
  holdAutoEnd(turnId: number): void {
    this.autoEndHeld = turnId;
  }

  /** З1000: several people on one device. */
  private get together(): boolean {
    return this.timing?.together === true;
  }

  /** З1000: a person on the shared device can still bid in the top auction, so it waits for them. */
  private personMayBid(s: MatchState): boolean {
    return (
      this.together &&
      pendingDecisions(s).some((p) => p.decision.kind === 'auction' && this.people.has(p.seat))
    );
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
      freeOrder: freeRoleOrder(s, rng, [...this.people], randomPicks),
    };
  }
}
