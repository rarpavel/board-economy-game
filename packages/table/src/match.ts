/**
 * One match in memory: engine state plus the append-only journal (spec v9 §16, D12, D18, D57, D82, D108; ADR 0003
 * §3–4; engine-draft §0, §3). The room serializes actions: each one is checked by the engine reducer, gets the
 * room's randomness glued in (dice, spare, deal), and is journaled exactly as applied, so replaying the journal
 * reproduces the state without a seed.
 */
import { reduce } from '@rollisle/engine';
import type {
  Action,
  DomainEvent,
  MatchState,
  RejectCode,
  RoleId,
  RulesetConfig,
  SeatId,
  Spare,
  SystemAction,
} from '@rollisle/engine';
import {
  globalMoment,
  pendingDecisions,
  rollMoment,
  toAction,
  type Chance,
  type Rng,
} from '@rollisle/bots';
import type { ClientIntent } from '@rollisle/protocol';
import type { StartPayload } from './deal.ts';
import { rollDie as die, shuffle } from './random.ts';

export interface JournalEntry {
  readonly seq: number;
  readonly actor: SeatId | 'system';
  readonly clientActionId?: string;
  readonly action: Action;
}

/** What one action did: journaled at `seq` with its domain events, or rejected (state unchanged). */
export type Outcome =
  | { readonly ok: true; readonly seq: number; readonly events: readonly DomainEvent[] }
  | { readonly ok: false; readonly code: RejectCode };

type Payload<A> = A extends SystemAction ? Omit<A, 'seq' | 'by'> : never;
export type SystemPayload = Payload<SystemAction>;

/** Answers kept per seat for duplicate client action ids (D18, D57); older ids are forgotten first. */
export const DEDUP_PER_SEAT = 256;

/** Replays a journal through the engine from nothing (engine-draft §6 inv. 6). */
export function replay(journal: readonly JournalEntry[]): MatchState {
  let state = null as unknown as MatchState;
  for (const e of journal) {
    const r = reduce(state, e.action);
    if (!r.ok) throw new Error(`journal seq ${e.seq} rejected on replay: ${r.error}`);
    state = r.state;
  }
  return state;
}

/**
 * Scenario audit r1 group 3 M1: the event batches of the journal's last actions (by seq), rebuilt by a replay after
 * a restart so the journal of one who comes back is not empty. History only: a journal that does not replay (or an
 * engine error) gives none rather than failing anything.
 */
export function recentEvents(
  journal: readonly JournalEntry[],
  keep: number,
): { seq: number; events: readonly DomainEvent[] }[] {
  try {
    let state = null as unknown as MatchState;
    let out: { seq: number; events: readonly DomainEvent[] }[] = [];
    for (const e of journal) {
      const r = reduce(state, e.action);
      if (!r.ok) return [];
      state = r.state;
      if (r.events.length > 0) out.push({ seq: e.seq, events: r.events });
      if (out.length > keep * 2) out = out.slice(-keep);
    }
    return out;
  } catch {
    return [];
  }
}

/** D108, D230: 3 spare dice and an order of all 20 cards for a reshuffle in the middle of an action. */
export function drawSpare(rng: Rng, config: RulesetConfig): Spare {
  return {
    dice: [die(rng), die(rng), die(rng)],
    deckOrder: shuffle(
      rng,
      config.deck.map((c) => c.id),
    ),
  };
}

/** Р6-К7: roles that work on their own, without decisions. */
export const SIMPLE_ROLES: readonly RoleId[] = ['builder', 'logist', 'traveler'];

/**
 * The free roles for SYS_ROLE_RESOLVE. D730: a bot whose two cards are both gone takes the first free one (D104), so
 * what a person picked stands last and the person's other card before it; otherwise a bot at a later place could take
 * the person's pick (D285). `randomPicks`: the room's choice for the seats out of time.
 */
export function freeRoleOrder(
  s: MatchState,
  rng: Rng,
  people: readonly SeatId[],
  randomPicks: Readonly<Partial<Record<SeatId, RoleId>>> = {},
): RoleId[] {
  const rp = s.rolePick;
  const held = new Set(people.flatMap((seat) => rp?.offers[seat] ?? []));
  const picked = new Set(people.map((seat) => rp?.picks[seat] ?? randomPicks[seat]));
  const rank = (role: RoleId): number => (picked.has(role) ? 2 : held.has(role) ? 1 : 0);
  return shuffle(rng, Object.keys(s.config.roles) as RoleId[]).sort((a, b) => rank(a) - rank(b));
}

export class Match {
  private current: MatchState;
  private readonly entries: JournalEntry[] = [];
  private readonly answers = new Map<SeatId, Map<string, Outcome>>();
  private outbox: { seq: number; events: readonly DomainEvent[] }[] = [];

  private readonly rng: Rng;

  /** `start` = SYS_START of a new match; null for a restored one (`Match.restore` fills the state). */
  private constructor(rng: Rng, start: StartPayload | null) {
    this.rng = rng;
    this.current = null as unknown as MatchState;
    if (start === null) return;
    const r = this.applySystem(start);
    if (!r.ok) throw new Error(`SYS_START rejected: ${r.code}`);
  }

  /**
   * SYS_START with the deal, then the role offers (D44): two different random roles per seat. `builderFor` (#95
   * decision 2, «Перша гра»): that seat is offered the Builder and a random other role, the other seats never the
   * Builder; the room then picks it for that seat. `newcomers` (Р6-К7): each of them gets one simple role among its
   * two, a different one each; with 4–5 newcomers those left without one get the usual draw. `humans` (D285): the
   * people's seats when bots play too; bots are dealt around the people's cards. Without any of them, the draws are
   * exactly as before.
   */
  static start(
    start: StartPayload,
    rng: Rng,
    builderFor: SeatId | null = null,
    newcomers: readonly SeatId[] = [],
    humans: readonly SeatId[] = [],
  ): Match {
    const m = new Match(rng, start);
    const roles = Object.keys(start.config.roles) as RoleId[];
    const others = roles.filter((r) => r !== 'builder');
    const simple = new Map<SeatId, RoleId>();
    if (builderFor === null && newcomers.length > 0) {
      const deal = shuffle(rng, SIMPLE_ROLES);
      shuffle(rng, newcomers).forEach((seat, i) => {
        const role = deal[i];
        if (role !== undefined) simple.set(seat, role);
      });
    }
    const offers: Partial<Record<SeatId, readonly [RoleId, RoleId]>> = {};
    for (const s of m.current.seats) {
      const own = simple.get(s.seat);
      if (own !== undefined) {
        const second = shuffle(
          rng,
          // «Одна з них проста»: the card beside it is never a simple one.
          roles.filter((r) => !SIMPLE_ROLES.includes(r)),
        )[0] as RoleId;
        offers[s.seat] = [own, second];
      } else if (builderFor === null) {
        const [a, b] = shuffle(rng, roles);
        offers[s.seat] = [a as RoleId, b as RoleId];
      } else if (s.seat === builderFor) {
        offers[s.seat] = ['builder', shuffle(rng, others)[0] as RoleId];
      } else {
        const [a, b] = shuffle(rng, others);
        offers[s.seat] = [a as RoleId, b as RoleId];
      }
    }
    // D285 (scenario audit r1 group 5 H1): with bots at the table, a bot is not offered a role a person holds a card
    // for, so a bot never takes the person's pick in the D104 order; when too few roles are left, the draw stands.
    if (humans.length > 0) {
      const held = new Set(humans.flatMap((seat) => offers[seat] ?? []));
      for (const s of m.current.seats) {
        const own = offers[s.seat];
        if (humans.includes(s.seat) || own === undefined || !own.some((r) => held.has(r))) continue;
        const pool = (builderFor === null ? roles : others).filter((r) => !held.has(r));
        if (pool.length < 2) continue;
        const [a, b] = shuffle(rng, pool);
        offers[s.seat] = [a as RoleId, b as RoleId];
      }
    }
    const r = m.applySystem({ type: 'SYS_ROLE_OFFERS', offers });
    if (!r.ok) throw new Error(`SYS_ROLE_OFFERS rejected: ${r.code}`);
    return m;
  }

  /**
   * A match rebuilt after a restart (#64) from its whole journal; `snapshot` (the latest stored state) saves
   * replaying what it covers. The duplicate-id answers are rebuilt from the journal's client action ids (D18, D57).
   */
  static restore(
    journal: readonly JournalEntry[],
    snapshot: { seq: number; state: MatchState } | null,
    rng: Rng,
  ): Match {
    const m = new Match(rng, null);
    m.entries.push(...journal);
    const last = journal[journal.length - 1]?.seq ?? 0;
    if (snapshot !== null && snapshot.seq <= last) {
      let state = snapshot.state;
      for (const e of journal.slice(snapshot.seq)) {
        const r = reduce(state, e.action);
        if (!r.ok) throw new Error(`journal seq ${e.seq} rejected on restore: ${r.error}`);
        state = r.state;
      }
      m.current = state;
    } else {
      m.current = replay(journal);
    }
    for (const e of journal) {
      if (e.actor === 'system' || e.clientActionId === undefined) continue;
      let seen = m.answers.get(e.actor);
      if (seen === undefined) {
        seen = new Map();
        m.answers.set(e.actor, seen);
      }
      seen.set(e.clientActionId, { ok: true, seq: e.seq, events: [] });
      if (seen.size > DEDUP_PER_SEAT) {
        const oldest = seen.keys().next();
        if (oldest.done !== true) seen.delete(oldest.value);
      }
    }
    return m;
  }

  /**
   * Spec §25 З980: a match on the device goes on from its saved state alone. Its journal starts here, so such a match
   * is never replayed or stored by the server.
   */
  static resume(state: MatchState, rng: Rng): Match {
    const m = new Match(rng, null);
    m.current = state;
    return m;
  }

  /**
   * Spec §25 З950: a table laid before the first move. The role offers are settled first (each seat takes its first
   * card; `lay` names the roles of the prepared table), then the state is replaced outside the journal, so a match
   * prepared this way is never stored or restored. The events so far are dropped: nobody has seen the start.
   */
  prepare(lay: (state: MatchState) => MatchState): void {
    for (const s of this.current.seats) {
      const role = this.current.rolePick?.offers[s.seat]?.[0];
      if (role !== undefined)
        this.apply(
          toAction({ type: 'PICK_ROLE', role }, s.seat, this.current.seq + 1, {
            dice: [die(this.rng), die(this.rng)],
            spare: drawSpare(this.rng, this.current.config),
            actionId: `prepare-${s.seat}`,
          }),
        );
    }
    this.advance();
    this.current = lay(this.current);
    this.outbox = [];
  }

  get state(): MatchState {
    return this.current;
  }

  get journal(): readonly JournalEntry[] {
    return this.entries;
  }

  /** Domain events of every action applied since the last call, by seq (for the room to send, D84). */
  drainEvents(): { seq: number; events: readonly DomainEvent[] }[] {
    const out = this.outbox;
    this.outbox = [];
    return out;
  }

  /**
   * A player intent from `seat` (ADR 0003 §3). A repeat of a client action id gets the first answer and is not
   * applied again (D18, D57).
   */
  /** Whether this id of the seat was answered already: a repeat gets its first answer, whatever the room thinks now. */
  answered(seat: SeatId, clientActionId: string): boolean {
    return this.answers.get(seat)?.has(clientActionId) === true;
  }

  submit(seat: SeatId, clientActionId: string, intent: ClientIntent): Outcome {
    let seen = this.answers.get(seat);
    if (seen === undefined) {
      seen = new Map();
      this.answers.set(seat, seen);
    }
    const earlier = seen.get(clientActionId);
    if (earlier !== undefined) return earlier;
    this.rng.at?.(rollMoment(this.current));
    const chance: Chance = {
      dice: [die(this.rng), die(this.rng)],
      spare: drawSpare(this.rng, this.current.config),
      // D57: BUILD_BASKET carries the client's own id into the journal.
      actionId: clientActionId,
    };
    const outcome = this.apply(
      toAction(intent, seat, this.current.seq + 1, chance),
      clientActionId,
    );
    seen.set(clientActionId, outcome);
    if (seen.size > DEDUP_PER_SEAT) {
      const oldest = seen.keys().next();
      if (oldest.done !== true) seen.delete(oldest.value);
    }
    return outcome;
  }

  /**
   * A system action at the next seq. SYS_TIMEOUT gets dice and spare: the default may roll (turnStep,
   * jailDecision, D259) or resume a move after a debt and draw a card (debt, cardChoice, D230).
   */
  applySystem(payload: SystemPayload): Outcome {
    const a = { ...payload, seq: (this.current?.seq ?? 0) + 1, by: 'system' } as SystemAction;
    if (a.type === 'SYS_TIMEOUT' && a.scope !== 'rolePick') {
      this.rng.at?.(rollMoment(this.current));
      return this.apply({
        ...a,
        dice: [die(this.rng), die(this.rng)],
        spare: drawSpare(this.rng, this.current.config),
      });
    }
    return this.apply(a);
  }

  /**
   * System steps that need no decision from anyone (engine-draft §4.1, §4.4, §4.8): role resolve once every seat
   * picked, the mini-deck reveal at a round start, the close of an auction nobody can still bid in, the default of
   * a debt whose debtor left. Runs until a seat must act or the match is over; returns what it applied. `people`: the
   * seats people hold, for the role resolve (`freeRoleOrder`).
   */
  advance(people: readonly SeatId[] = []): Outcome[] {
    const out: Outcome[] = [];
    for (let guard = 0; guard < 1000; guard++) {
      const step = this.nextAutomatic(people);
      if (step === null) return out;
      const r = this.applySystem(step);
      out.push(r);
      if (!r.ok) throw new Error(`room step ${step.type} rejected: ${r.code}`);
    }
    throw new Error('room steps did not settle');
  }

  private nextAutomatic(people: readonly SeatId[]): SystemPayload | null {
    const s = this.current;
    if (s.status === 'finished') return null;
    // An open trade offer blocks nothing (engine-draft §4.6): its reply is not a reason to wait.
    if (pendingDecisions(s).some((p) => p.decision.kind !== 'tradeReply')) return null;
    if (s.status === 'rolePick') {
      return {
        type: 'SYS_ROLE_RESOLVE',
        randomPicks: {},
        freeOrder: freeRoleOrder(s, this.rng, people),
      };
    }
    if (s.roundStart) {
      this.rng.at?.(globalMoment(s));
      return { type: 'SYS_GLOBAL_DRAW', order: shuffle(this.rng, s.config.globalMiniDeck) };
    }
    const top = s.interrupts[s.interrupts.length - 1];
    if (top?.kind === 'auction') return { type: 'SYS_AUCTION_CLOSE' };
    if (top?.kind === 'debt') {
      return { type: 'SYS_TIMEOUT', scope: 'debt', turnId: s.turn?.turnId ?? -1 };
    }
    return null;
  }

  private apply(action: Action, clientActionId?: string): Outcome {
    const r = reduce(this.current, action);
    if (!r.ok) return { ok: false, code: r.error };
    this.current = r.state;
    this.entries.push({
      seq: action.seq,
      actor: action.by,
      ...(clientActionId === undefined ? {} : { clientActionId }),
      action,
    });
    this.outbox.push({ seq: action.seq, events: r.events });
    return { ok: true, seq: action.seq, events: r.events };
  }
}
