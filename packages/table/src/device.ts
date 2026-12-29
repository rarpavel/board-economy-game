/**
 * A match on the player's own device (spec §25 З980): one person and bots, or several people who pass the device round
 * (З1000), no server. It runs the same match, timers,
 * bots and projections as the server's room and speaks the room's messages (protocol 8), so the screens do not know the
 * difference. Only the order of calls lives here, as in the room's `fireDue` / `afterChange` / `takeAction`; what a
 * room needs for several people, rejoins, storage and rewards has no place in it.
 *
 * «Без таймерів» always (D1241): decisions wait for the person, an auction still closes on its own as in a room, and the
 * match stands while the tab is hidden or the device sleeps. The match is kept by
 * `save` after every change (D1243) and `null` is saved when it is over.
 *
 * З1000: the messages always show what one viewer may see: the person who holds the device, or, while it is passed on or
 * lies on the table for an auction, a spectator. `host.ask` tells the screen which of these it is.
 */
import {
  createBot,
  dealStyles,
  pendingDecisions,
  type BotLevel,
  type BotStyle,
  type Rng,
} from '@rollisle/bots';
import {
  ENGINE_VERSION,
  project,
  type MatchState,
  type SeatId,
  type SystemAction,
  type Viewer,
} from '@rollisle/engine';
import {
  ActionEnvelope,
  ClientActionId,
  MAX_LIMIT_MIN,
  PROTOCOL_VERSION,
  type ChallengeId,
  type RoomSkinId,
  type SeatCommand,
} from '@rollisle/protocol';
import {
  challengeById,
  CHALLENGE_YOU,
  layChallenge,
  type ChallengeTable,
} from '@rollisle/protocol/challenges';
import { dailyDice, dailyTable, diceSeed, seedOf } from '@rollisle/protocol/daily';
import type { DayId } from '@rollisle/protocol/day';
import { dealStart, matchSetup } from './deal.ts';
import { Match } from './match.ts';
import {
  emergencyNotices,
  eventMessages,
  historyMessage,
  keepRecent,
  noticeMessages,
  stateMessage,
  timeoutNotice,
  type EventBatch,
  type EventsMessage,
  type HistoryMessage,
  type Notice,
  type Outgoing,
} from './outbound.ts';
import { shuffle } from './random.ts';
import { BOT_DELAY_MS, BOT_ROUTINE_DELAY_MS, RoomBots } from './room-bots.ts';
import { RoomTimers, type RoomTiming, type TimersSnapshot } from './timers.ts';
import { TradeGate } from './trade-gate.ts';

/** What the person chose before the start. */
export type DeviceSetup =
  | {
      readonly kind: 'solo';
      /** The person and the bots, 2–5. */
      readonly seats: number;
      readonly limitMin?: number | undefined;
      readonly level: BotLevel;
    }
  | { readonly kind: 'challenge'; readonly id: ChallengeId }
  /** З1020: the challenge of a date, with the dice and cards of that date. */
  | { readonly kind: 'daily'; readonly day: DayId }
  | {
      /** З1000: several people on this device, bots on the other seats. */
      readonly kind: 'together';
      /** 2–5 people; the names stay on the device. */
      readonly names: readonly string[];
      readonly bots: number;
      readonly limitMin?: number | undefined;
      readonly level: BotLevel;
    };

/** З1000: why the device goes to a person. `rejected`: `from` turned their offer down. */
export type PassWhy = 'role' | 'turn' | 'card' | 'debt' | 'trade' | 'rejected';

/** З1000: what the table asks of the people round one device; null = the person who holds it plays on. */
export type TableAsk =
  | {
      readonly kind: 'pass';
      readonly to: SeatId;
      readonly why: PassWhy;
      readonly from?: SeatId;
    }
  /**
   * The device lies on the table: everyone bids on the same card. `open` = one of the people may bid now or lead and
   * have to bid again; false = they said «Більше ніхто» and the bots go on without them (passes are final).
   */
  | { readonly kind: 'auction'; readonly open: boolean };

/** An unfinished match as the device keeps it. Read back only by the same engine (`savedMatch`). */
export interface DeviceSave {
  /** 2 = several people (З1000), 3 = the challenge of a day (З1020): a build that does not know them must not offer it. */
  readonly v: 1 | 2 | 3;
  readonly engine: string;
  readonly matchId: string;
  readonly setup: DeviceSetup;
  readonly skin: RoomSkinId;
  readonly you: SeatId;
  /** З1000: the seat of each of `setup.names`; absent = `you` alone. */
  readonly people?: readonly SeatId[];
  /** З1020: which draw the day had; another calendar would go on with another goal and other dice. */
  readonly draw?: string;
  readonly state: MatchState;
  readonly timers: TimersSnapshot;
  /** The last events, for the journal on the screen. */
  readonly recent: readonly EventBatch[];
}

export interface DeviceHost {
  readonly rng: Rng;
  readonly now: () => number;
  /** Runs `fn` after `ms`; the returned function cancels it. */
  readonly schedule: (fn: () => void, ms: number) => () => void;
  readonly newId: () => string;
  readonly send: (msg: Outgoing | EventsMessage | HistoryMessage) => void;
  /** `null` when there is nothing to go on with. */
  readonly save: (match: DeviceSave | null) => void;
  /** З1000: told after the messages of the view it belongs to. */
  readonly ask?: (ask: TableAsk | null) => void;
}

const SAVE_VERSION = { solo: 1, challenge: 1, together: 2, daily: 3 } as const;
/** Events kept for the journal after the page is opened again: as many as one `history` message holds. */
const RECENT_KEPT = 64;
/** After a refused step of the table itself (a bug) it tries again this much later instead of at once. */
const RETRY_MS = 1000;
/** A step this late was not a slow tab: the device slept, and the match does not count that time. */
const SLEPT_MS = 30_000;
/** Answers of the turn's own player that start its auto-end window at once (D267), as in the room. */
const TURN_ANSWERS: ReadonlySet<string> = new Set([
  'ROLL',
  'JAIL_PAY',
  'JAIL_USE_PASS',
  'BUY',
  'DECLINE_BUY',
  'CARD_CHOOSE',
]);

/** The saved match when this build can go on with it (the rules must be the very same), else null. */
export function savedMatch(raw: unknown): DeviceSave | null {
  const s = raw as Partial<DeviceSave> | null | undefined;
  return (s?.v === 1 ||
    (s?.v === 2 && Array.isArray(s.people)) ||
    (s?.v === 3 && s.setup?.kind === 'daily' && s.draw === drawOf(s.setup.day))) &&
    s.engine === ENGINE_VERSION &&
    typeof s.matchId === 'string' &&
    s.state?.status !== undefined &&
    s.state.status !== 'finished'
    ? (s as DeviceSave)
    : null;
}

const drawOf = (day: DayId): string => diceSeed(seedOf(day));

/** The prepared table of a challenge; null for a match dealt as usual. */
function preparedTable(setup: DeviceSetup): ChallengeTable | null {
  if (setup.kind === 'challenge') return challengeById(setup.id);
  return setup.kind === 'daily' ? dailyTable(setup.day) : null;
}

/** Dice, cards and the bots' chance: of the device, or, for the challenge of a day, of that day. */
const chanceOf = (setup: DeviceSetup, host: DeviceHost): Rng =>
  setup.kind === 'daily' ? dailyDice(setup.day) : host.rng;

export class DeviceTable {
  readonly matchId: string;
  private readonly host: DeviceHost;
  private readonly rng: Rng;
  private readonly setup: DeviceSetup;
  private readonly skin: RoomSkinId;
  private readonly you: SeatId;
  /** Everyone who plays on this device; `you` alone in a solo match or a challenge. */
  readonly people: readonly SeatId[];
  /** Whose view the screen has; null = the public one (З1000). */
  private holder: SeatId | null;
  /** Who held the device last: they take it back after an auction without being asked. */
  private lastHolder: SeatId | null = null;
  private asked: TableAsk | null = null;
  /** The person whose offer another person has just turned down, and who did it. */
  private turnedDown: {
    readonly to: SeatId;
    readonly from: SeatId;
    readonly turnId: number | undefined;
  } | null = null;
  private hidden = false;
  private readonly match: Match;
  private readonly timers: RoomTimers;
  private readonly bots: RoomBots;
  private readonly gate: TradeGate;
  private readonly styles: ReadonlyMap<SeatId, BotStyle>;
  private recent: readonly EventBatch[];
  private cancelWake: (() => void) | null = null;
  /** When the planned step was to run; null = nothing planned. */
  private wakeAt: number | null = null;
  private retryAt = 0;
  private closed = false;

  private constructor(
    host: DeviceHost,
    at: Omit<DeviceSave, 'v' | 'engine' | 'state' | 'timers'>,
    match: Match,
    timers: RoomTimers,
  ) {
    this.host = host;
    this.rng = chanceOf(at.setup, host);
    this.matchId = at.matchId;
    this.setup = at.setup;
    this.skin = at.skin;
    this.you = at.you;
    this.people = at.people ?? [at.you];
    this.holder = at.setup.kind === 'together' ? null : at.you;
    this.recent = at.recent;
    this.match = match;
    this.timers = timers;
    timers.setPeople(this.people);
    const { settings, seats } = match.state;
    this.gate = new TradeGate(settings.tradeCooldownSec * 1000, match.state);
    const level = 'level' in at.setup ? at.setup.level : (preparedTable(at.setup)?.bots ?? 'easy');
    const botSeats = seats.map((x) => x.seat).filter((seat) => !this.people.includes(seat));
    this.styles = level === 'expert' ? dealStyles(at.matchId, botSeats) : new Map();
    this.bots = new RoomBots(
      new Map(botSeats.map((seat) => [seat, createBot(level, this.styles.get(seat))])),
      this.people,
      BOT_DELAY_MS,
      () => null,
      BOT_ROUTINE_DELAY_MS,
    );
  }

  static start(host: DeviceHost, setup: DeviceSetup, skin: RoomSkinId): DeviceTable {
    const rng = chanceOf(setup, host);
    rng.at?.('start');
    const challenge = preparedTable(setup);
    const persons = setup.kind === 'together' ? setup.names.length : 1;
    const seats =
      setup.kind === 'challenge' || setup.kind === 'daily'
        ? 1 + (challenge?.rivals.length ?? 0)
        : setup.kind === 'together'
          ? persons + setup.bots
          : setup.seats;
    const { settings, timing, config } = matchSetup(seats, {
      noTimers: true,
      limitMin:
        'limitMin' in setup ? setup.limitMin : challenge === null ? undefined : MAX_LIMIT_MIN,
    });
    const humans = Array.from({ length: persons }, (_, i) => `human-${i}`);
    const everyone = [...humans, ...Array.from({ length: seats - persons }, (_, i) => `bot-${i}`)];
    // The person of a challenge sits first (З950); elsewhere the turn order is drawn, as in a room.
    const seatOrder = challenge === null ? shuffle(rng, everyone) : everyone;
    const people = humans.map((h) => seatOrder.indexOf(h) as SeatId);
    const you = challenge === null ? (people[0] as SeatId) : CHALLENGE_YOU;
    const match = Match.start(
      dealStart({ settings, timing, config }, seatOrder, rng),
      rng,
      null,
      [],
      people,
    );
    if (challenge !== null) match.prepare((state) => layChallenge(state, challenge));
    const table = new DeviceTable(
      host,
      {
        matchId: `device-${host.newId()}`,
        setup,
        skin,
        you,
        ...(setup.kind === 'together' ? { people } : {}),
        recent: [],
      },
      match,
      new RoomTimers(settings, host.now(), timingOf(setup, timing)),
    );
    table.welcome();
    table.afterChange(match.drainEvents());
    return table;
  }

  /** Goes on with a match `savedMatch` gave; throws when its state is not one this build can show. */
  static resume(host: DeviceHost, saved: DeviceSave): DeviceTable {
    const { state } = saved;
    const { timing } = matchSetup(state.seats.length, {
      noTimers: true,
      limitMin: state.settings.matchLimitMin,
    });
    const table = new DeviceTable(
      host,
      saved,
      Match.resume(state, chanceOf(saved.setup, host)),
      RoomTimers.restore(state.settings, host.now(), saved.timers, timingOf(saved.setup, timing)),
    );
    // Checked before anything is sent: a broken save fails here, not on the screen.
    const now = stateMessage(state, table.viewer);
    const history = historyMessage(saved.recent, state, table.viewer);
    table.welcome();
    host.send(now);
    if (history !== null) host.send(history);
    table.afterChange([]);
    return table;
  }

  /** The person's action; the answer comes as `accepted` or `rejected`, like the room's. */
  act(raw: unknown): void {
    if (this.closed) return;
    const id = ClientActionId.safeParse(
      (raw as { clientActionId?: unknown } | null)?.clientActionId,
    );
    const reject = (code: Extract<Outgoing, { type: 'rejected' }>['code']): void =>
      this.host.send({ type: 'rejected', clientActionId: id.success ? id.data : null, code });
    try {
      this.take(raw, reject);
    } catch (e) {
      console.error('device match: action failed', e);
      reject('INTERNAL_ERROR');
    }
  }

  private take(
    raw: unknown,
    reject: (code: Extract<Outgoing, { type: 'rejected' }>['code']) => void,
  ): void {
    // An action comes from a visible tab.
    this.setHidden(false);
    this.skipSleep();
    this.fireDue();
    const parsed = ActionEnvelope.safeParse(raw);
    if (!parsed.success) return reject('INVALID_MESSAGE');
    const { seatId, clientActionId, action } = parsed.data;
    if (!this.mayAct(seatId, action.type)) return reject('NOT_YOUR_SEAT');
    const before = this.match.state;
    if (
      !this.match.answered(seatId, clientActionId) &&
      this.gate.refuses(before, seatId, action, this.host.now())
    )
      return reject('TRADE_COOLDOWN');
    const outcome = this.match.submit(seatId, clientActionId, action);
    if (!outcome.ok) return reject(outcome.code);
    if (outcome.seq > before.seq) {
      this.match.advance(this.people);
      const batches = this.match.drainEvents();
      const ownAction = before.turn?.seat === seatId && TURN_ANSWERS.has(action.type);
      this.afterChange(batches, [], batches, ownAction);
    }
    this.host.send({ type: 'accepted', clientActionId, seq: outcome.seq });
  }

  /** The person who holds the device; during a shared auction anyone round the table, for a bid or a pass. */
  private mayAct(seat: SeatId, type: string): boolean {
    if (this.asked?.kind === 'auction')
      return this.people.includes(seat) && (type === 'BID' || type === 'AUCTION_PASS');
    return seat === this.holder;
  }

  /** З1000: the person the table asked for has the device now. */
  takeDevice(seat: SeatId): void {
    if (this.closed || this.asked?.kind !== 'pass' || this.asked.to !== seat) return;
    this.asked = null;
    this.turnedDown = null;
    this.holder = seat;
    this.lastHolder = seat;
    this.standOrGo();
    this.welcome();
    this.host.send(stateMessage(this.match.state, this.viewer));
    this.host.send(this.presence());
    this.sendTimers();
    this.host.ask?.(null);
    this.wakeLater();
  }

  /** З1000: nobody round the table bids more: everyone who still could passes. */
  noMoreBids(): void {
    if (this.closed || this.asked?.kind !== 'auction') return;
    const lot = (): string => {
      const top = this.match.state.interrupts.at(-1);
      return top?.kind === 'auction' ? `${top.cell}:${top.high?.bid ?? ''}` : '';
    };
    const seen = lot();
    this.skipSleep();
    this.fireDue();
    // A late bid of a bot, or the next lot: they said it of what they saw.
    if (lot() !== seen) return;
    for (const seat of this.people) {
      const bids = pendingDecisions(this.match.state).some(
        (p) => p.seat === seat && p.decision.kind === 'auction',
      );
      if (bids) this.match.submit(seat, this.host.newId(), { type: 'AUCTION_PASS' });
    }
    this.match.advance(this.people);
    const batches = this.match.drainEvents();
    if (batches.length > 0) this.afterChange(batches);
  }

  /**
   * З1000: who has passed in the auction, for a person with the «Аукціоніст» role, whose right it is (§16); null for
   * anyone else. Asked for by their own tap: the shared card does not show it.
   */
  passedFor(seat: SeatId): readonly SeatId[] | null {
    const { state } = this.match;
    if (this.asked?.kind !== 'auction' || !this.people.includes(seat)) return null;
    const shown = project(state, { kind: 'seat', seat }).interrupts.at(-1);
    return shown?.kind === 'auction' ? (shown.passed ?? null) : null;
  }

  /** З1000: a person who has not passed, the leader too: they may be outbid. */
  private mayBid(): boolean {
    const { state } = this.match;
    const top = state.interrupts.at(-1);
    return (
      top?.kind === 'auction' &&
      this.people.some(
        (seat) =>
          top.eligible.includes(seat) &&
          !top.passed.includes(seat) &&
          state.seats[seat]?.status === 'active',
      )
    );
  }

  /**
   * З1000: whom the match waits for among the people: everyone (an auction), one person, or nobody. An offer from one
   * person to another is answered first; an offer from a bot waits until its receiver has the device anyway, so it does
   * not send the device round (D1262).
   */
  private needed(): 'auction' | Omit<Extract<TableAsk, { kind: 'pass' }>, 'kind'> | null {
    const { state } = this.match;
    if (state.status === 'finished') return null;
    const top = state.interrupts.at(-1);
    const active = (seat: SeatId): boolean =>
      this.people.includes(seat) && state.seats[seat]?.status === 'active';
    if (top?.kind === 'auction') return top.eligible.some(active) ? 'auction' : null;
    const waits = pendingDecisions(state).filter((p) => active(p.seat));
    const debtor = top?.kind === 'debt' ? top.debtor : null;
    for (const { seat, decision } of waits) {
      if (decision.kind !== 'tradeReply') continue;
      const from = state.trades[decision.offerId]?.from;
      if (from === undefined || !active(from)) continue;
      // During a debt only the debtor's own trades can be agreed (D48).
      if (top !== undefined && from !== debtor && seat !== debtor) continue;
      return { to: seat, why: 'trade', from };
    }
    const own = waits.filter((p) => p.decision.kind !== 'tradeReply');
    // Roles are picked from the last seat to the first, so whoever moves first has the device already.
    const next = state.status === 'rolePick' ? own.at(-1) : own[0];
    if (next === undefined) return null;
    const { kind } = next.decision;
    if (this.turnedDown?.to === next.seat && this.turnedDown.turnId === state.turn?.turnId)
      return { to: next.seat, why: 'rejected', from: this.turnedDown.from };
    return {
      to: next.seat,
      why:
        kind === 'rolePick'
          ? 'role'
          : kind === 'cardChoice'
            ? 'card'
            : kind === 'debt'
              ? 'debt'
              : 'turn',
    };
  }

  /** З1000: whose view the screen gets now and what the table asks. True when the view changed. */
  private settleView(): boolean {
    if (this.setup.kind !== 'together') return false;
    const { state } = this.match;
    const before = this.holder;
    const need = this.needed();
    this.asked = null;
    if (need === 'auction') {
      this.holder = null;
      this.asked = { kind: 'auction', open: this.mayBid() };
    } else if (need === null) {
      // After an auction in a bot's turn the device is again with the one who had it.
      const seat = this.holder ?? this.lastHolder;
      const plays = seat !== null && state.seats[seat]?.status === 'active';
      this.holder = state.status !== 'finished' && plays ? seat : null;
    } else if (need.to !== this.holder) {
      if (this.holder === null && this.lastHolder === need.to) this.holder = need.to;
      else {
        this.holder = null;
        this.asked = { kind: 'pass', ...need };
        if (need.why === 'trade' && state.turn !== null) this.timers.holdAutoEnd(state.turn.turnId);
      }
    }
    return this.holder !== before;
  }

  /** The tab's state; every other word about a seat is for a table with people or timers. */
  seat(cmd: SeatCommand): void {
    if (cmd.type === 'presence') this.setHidden(cmd.state === 'background');
    else if (cmd.type === 'continue') this.setHidden(false);
  }

  /** Stops for good. What was saved stays as it is. */
  close(): void {
    this.closed = true;
    this.cancelWake?.();
    this.cancelWake = null;
  }

  private get viewer(): Viewer {
    return this.holder === null ? { kind: 'spectator' } : { kind: 'seat', seat: this.holder };
  }

  private setHidden(hidden: boolean): void {
    const { state } = this.match;
    if (this.closed || state.status === 'finished' || hidden === this.hidden) return;
    this.hidden = hidden;
    this.standOrGo();
    this.host.send({
      type: 'notice',
      seq: state.seq,
      notice: { kind: hidden ? 'soloPause' : 'resumed' },
    });
    this.keep();
    this.sendTimers();
    this.wakeLater();
  }

  /** The match stands while the tab is hidden or the device goes from hand to hand (З1000). */
  private standOrGo(): void {
    const { state } = this.match;
    const { timers } = this;
    const stand = this.hidden || this.asked?.kind === 'pass';
    if (stand === timers.standingStill) return;
    const now = this.host.now();
    timers.sync(state, now);
    timers.stand(stand, now);
    if (stand) return;
    timers.sync(state, now);
    this.bots.sync(state, now, timers.botsMayActAt);
  }

  /** The planned step came. A failure (a bug) must not stop the match: it tries again a little later. */
  private wake(): void {
    try {
      this.skipSleep();
      this.fireDue();
    } catch (e) {
      console.error('device match: step failed', e);
      this.retryAt = this.host.now() + RETRY_MS;
      this.wakeLater();
    }
  }

  /** The device slept past the planned step: that time is a pause, not play. */
  private skipSleep(): void {
    const now = this.host.now();
    if (this.closed || this.timers.standingStill) return;
    if (this.wakeAt === null || now - this.wakeAt < SLEPT_MS) return;
    const { state } = this.match;
    this.timers.sync(state, this.wakeAt);
    this.timers.stand(true, this.wakeAt);
    this.timers.stand(false, now);
    this.timers.sync(state, now);
    this.bots.sync(state, now, this.timers.botsMayActAt);
    this.wakeAt = null;
  }

  /** Every step whose moment has come: the clock's, then the bots'. */
  private fireDue(): void {
    if (this.closed || this.timers.standingStill || this.match.state.status === 'finished') return;
    const { match, timers, bots, host } = this;
    const batches: EventBatch[] = [];
    const notices: Notice[] = [];
    let fresh: EventBatch[] = [];
    for (let guard = 0; guard < 100; guard++) {
      const now = host.now();
      timers.sync(
        match.state,
        now,
        fresh.flatMap((b) => b.events),
      );
      bots.sync(match.state, now, timers.botsMayActAt);
      fresh = [];
      if (now < this.retryAt) break;
      const before = match.state;
      const step = this.personOut() ? NO_HUMANS : timers.due(before, now, this.rng);
      if (step !== null) {
        const r = match.applySystem(step);
        if (!r.ok) {
          console.error(`device match: ${step.type} rejected: ${r.code}`);
          this.retryAt = now + RETRY_MS;
          break;
        }
        const notice = timers.lastDueSilent ? null : timeoutNotice(before, step, match.state.seq);
        if (notice !== null) notices.push(notice);
      } else {
        const move = bots.due(before, now, this.rng);
        if (move === null) break;
        // D231: the cooldown holds for bots too; a refused bot decides again after its delay.
        if (this.gate.refuses(before, move.seat, move.intent, now)) continue;
        const r = match.submit(move.seat, host.newId(), move.intent);
        if (!r.ok) {
          console.error(`device match: bot's ${move.intent.type} rejected: ${r.code}`);
          continue;
        }
      }
      match.advance(this.people);
      fresh = match.drainEvents();
      batches.push(...fresh);
    }
    if (batches.length > 0) this.afterChange(batches, notices, fresh);
    else this.wakeLater();
  }

  /** D157: every person is bankrupt or gave up, so the match ends by capital. */
  private personOut(): boolean {
    const { state } = this.match;
    return (
      state.status === 'playing' &&
      this.people.every((seat) => state.seats[seat]?.status !== 'active')
    );
  }

  /** `unsynced`: the events the timers have not seen yet. */
  private afterChange(
    batches: readonly EventBatch[],
    notices: readonly Notice[] = [],
    unsynced: readonly EventBatch[] = batches,
    ownAction = false,
  ): void {
    const { match, timers } = this;
    const { state } = match;
    const now = this.host.now();
    this.gate.observe(
      state,
      batches.flatMap((b) => b.events),
      now,
    );
    timers.sync(
      state,
      now,
      unsynced.flatMap((b) => b.events),
      0,
      ownAction,
    );
    this.bots.sync(state, now, timers.botsMayActAt);
    this.recent = keepRecent([...this.recent, ...batches], RECENT_KEPT);
    for (const e of batches.flatMap((b) => b.events))
      if (e.type === 'TRADE_REJECTED' && this.people.includes(e.payload.to))
        this.turnedDown = {
          to: e.payload.from,
          from: e.payload.to,
          turnId: state.turn?.turnId,
        };
    // The events were for whoever had the device when they happened.
    const seenBy = this.viewer;
    const turned = this.settleView();
    this.standOrGo();
    this.keep();
    this.wakeLater();
    const { send } = this.host;
    for (const b of batches) for (const m of eventMessages(b, state, seenBy)) send(m);
    if (turned) this.welcome();
    send(stateMessage(state, this.viewer));
    send(this.presence());
    this.sendTimers();
    for (const m of noticeMessages([...notices, ...emergencyNotices(batches)], this.viewer))
      send(m);
    if (this.setup.kind === 'together') this.host.ask?.(this.asked);
  }

  private keep(): void {
    const { state } = this.match;
    this.host.save(
      state.status === 'finished'
        ? null
        : {
            v: SAVE_VERSION[this.setup.kind],
            engine: ENGINE_VERSION,
            matchId: this.matchId,
            setup: this.setup,
            skin: this.skin,
            you: this.you,
            ...(this.setup.kind === 'together' ? { people: this.people } : {}),
            ...(this.setup.kind === 'daily' ? { draw: drawOf(this.setup.day) } : {}),
            state,
            timers: this.timers.snapshot(),
            recent: this.recent,
          },
    );
  }

  private wakeLater(): void {
    this.cancelWake?.();
    this.cancelWake = null;
    this.wakeAt = null;
    const { state } = this.match;
    if (this.closed || this.timers.standingStill || state.status === 'finished') return;
    const now = this.host.now();
    const at = Math.max(
      this.personOut()
        ? now
        : Math.min(
            this.timers.nextWake(state, now) ?? Number.POSITIVE_INFINITY,
            this.bots.nextWake() ?? Number.POSITIVE_INFINITY,
          ),
      this.retryAt,
    );
    if (!Number.isFinite(at)) return;
    this.wakeAt = at;
    this.cancelWake = this.host.schedule(() => this.wake(), Math.max(0, at - now));
  }

  private welcome(): void {
    const { send } = this.host;
    send({
      type: 'welcome',
      protocolVersion: PROTOCOL_VERSION,
      matchId: this.matchId,
      seat: this.holder,
      config: this.match.state.config,
    });
    send({ type: 'roomSkin', skin: this.skin });
    if (this.styles.size > 0)
      send({
        type: 'botStyles',
        seats: [...this.styles].map(([seat, style]) => ({ seat, style })),
      });
    send({ type: 'seatSlots', seats: this.people.map((seat, slot) => ({ seat, slot })) });
  }

  private presence(): Outgoing {
    const { state } = this.match;
    return {
      type: 'presence',
      seq: state.seq,
      seats: state.seats.map(({ seat }) => ({
        seat,
        control: this.people.includes(seat) ? 'human' : 'bot',
        connected: true,
      })),
    };
  }

  private sendTimers(): void {
    const { state } = this.match;
    const { timers } = this;
    const now = this.host.now();
    this.host.send({
      type: 'timers',
      seq: state.seq,
      clockMs: Math.floor(timers.clockMs),
      limitMs: state.settings.matchLimitMin * 60_000,
      deadlines: timers.deadlines().map((d) => ({
        scope: d.scope,
        seat: d.seat,
        msLeft: Math.max(0, Math.floor(d.at - now)),
        ...(d.auto === true ? { auto: true as const } : {}),
      })),
      zapas: timers.zapasLeft(),
      turnBudgetMs: timers.turnBudgetMs,
      turnBudgetMsLeft:
        timers.turnBudgetMsLeft === null ? null : Math.floor(timers.turnBudgetMsLeft),
    });
  }
}

function timingOf(setup: DeviceSetup, timing: RoomTiming): RoomTiming {
  return setup.kind === 'together' ? { ...timing, together: true } : timing;
}

const NO_HUMANS = { type: 'SYS_NO_HUMANS' } as const satisfies Partial<SystemAction>;
