/**
 * When a ledger hint is due and when a concept is learned (#96 decisions 1–3; spec §13 D16, D61, D62, D117, D154;
 * texts-v1 §3). Pure: the room calls `hintsFor` after each applied action for every human seat, sends what it
 * returns to that seat only, then records the shows (`afterShown`) and the actions (`learnedBy`) in the seat's ledger.
 *
 * Rules the room relies on:
 * - A concept hints at most once per match and never once it is learned (`done`).
 * - On-card concepts (L01, L02, L09) come with their decision card and cost no hint budget (D61).
 * - At most one line hint per seat per turn (D16), never while an auction is open or during the seat's own debt. The
 *   one exception is L06 for a group completed in this action (clarity audit r2 H3, spec §25 З130).
 * - When several line hints are due at once, the first of `LINE_PRIORITY` wins: the ones with an action button first.
 *   The others are not queued: event triggers come again (still unlearned), and a hint tied to a one-off change
 *   (L04, L15) waits for the next match, as «перша поява» in any match allows; L04 also comes back at the seat's turn
 *   start until its first deal (spec §25 З361). L06 comes back when the seat's turn starts
 *   while it holds a full group it can build on.
 * - L07 approximates «"+" недоступний через D56» by the seat's own level: the built cell is on cooldown from then.
 */
import type {
  CellIndex,
  DomainEvent,
  GroupId,
  MatchState,
  Money,
  RoleDef,
  RoleId,
  SeatId,
} from '@rollisle/engine';
import { ON_CARD_CONCEPTS } from './ledger.ts';
import type { HintMessage, LedgerConcept, OfferButton } from './ledger.ts';

export interface LedgerEntry {
  readonly shown: number;
  readonly done: boolean;
}
/** One player's ledger; a missing concept = never shown, not learned. */
export type Ledger = Readonly<Partial<Record<LedgerConcept, LedgerEntry>>>;

/** texts-v1 §3 «Засвоєно» counted in shows; the other concepts are learned only by an action (`learnedBy`). */
export const LEARNED_AFTER_SHOWS: Readonly<Partial<Record<LedgerConcept, number>>> = {
  L03: 2,
  L07: 2,
  L11: 2,
  L12: 2,
  L13: 2,
  L14: 2,
  L15: 1,
  L16: 2,
};

/** Order among line hints due after the same action: action buttons first (D63 initiation), then by id. */
export const LINE_PRIORITY: readonly LedgerConcept[] = [
  'L06',
  'L11',
  'L04',
  'L08',
  'L03',
  'L05',
  'L07',
  'L10',
  'L12',
  'L13',
  'L14',
  'L15',
  'L16',
];

export interface HintInput {
  readonly seat: SeatId;
  /** The state before and after the action, unprojected (the room's own). */
  readonly before: MatchState;
  readonly after: MatchState;
  /** The action's events, unprojected. */
  readonly events: readonly DomainEvent[];
  readonly ledger: Ledger;
  /** Concepts already sent to this seat in this match. */
  readonly sentInMatch: ReadonlySet<LedgerConcept>;
  /** A line hint already went to this seat in the current turn (D16). */
  readonly lineSentThisTurn: boolean;
  /**
   * Facts only the room knows: «Запас» started to run for this seat (L16); this seat's trade offer follows its own
   * offer rejected by the same seat within the trade cooldown (negotiator L14); the two below.
   */
  readonly signals?: {
    readonly zapasStarted?: boolean;
    readonly offerAfterReject?: boolean;
    /** The seat opened the trade panel for the first time (L05 «перший тап «Обмін»»). */
    readonly tradeOpened?: boolean;
    /** The seat's level was refused with INSUFFICIENT_CASH outside a debt (L08, second trigger). */
    readonly levelShort?: boolean;
  };
  /** The L04 button for `cell` held by `target` (D245): computed by the room from the bots' minimums. */
  readonly offer: (target: SeatId, cell: CellIndex) => OfferButton | null;
}

/** Hints due to `seat` after the action: on-card ones, then at most one line hint. */
export function hintsFor(input: HintInput): HintMessage[] {
  const due = (c: LedgerConcept): boolean =>
    input.ledger[c]?.done !== true && !input.sentInMatch.has(c);
  // A seat that left the match only watches (D255): no hints.
  if (input.after.seats[input.seat]?.status !== 'active') return [];
  const out: HintMessage[] = [];
  for (const h of onCardHints(input)) if (due(h.concept)) out.push(h);
  if (lineBlocked(input.after, input.seat)) return out;
  if (input.lineSentThisTurn) {
    // Clarity audit r2 H3: a group completed later in a turn that already had its line hint (often a turn with a
    // double) still gets L06, the one hint with a build button; any other line hint waits for the next turn (D16).
    const fresh = newGroupHint(input.before, input.after, input.seat);
    if (fresh !== null && due(fresh.concept)) out.push(fresh);
    return out;
  }
  const line = lineHints(input).filter((h) => due(h.concept));
  // Spec §25 З361 (D621; code audit r5 M1): «Збери групу» comes back when the seat's turn starts while it holds two of
  // a group whose third is at another active seat, until its first deal: a person who never offers lost to the easy
  // bots, which trade among themselves.
  // It only fills a turn no other line hint wants, so it never shuts out one (D16).
  if (input.ledger.L04?.done !== true && line.length === 0) {
    const again = heldTwoHint(input);
    if (again !== null) line.push(again);
  }
  line.sort((a, b) => LINE_PRIORITY.indexOf(a.concept) - LINE_PRIORITY.indexOf(b.concept));
  const first = line[0];
  if (first !== undefined) out.push(first);
  return out;
}

/** Whether a hint for `concept` costs the D154 budget and counts as the turn's line hint. */
export function isLineHint(concept: LedgerConcept): boolean {
  return !ON_CARD_CONCEPTS.includes(concept);
}

/** The ledger entry after one more show; learned when texts-v1 counts shows for it. */
export function afterShown(entry: LedgerEntry | undefined, concept: LedgerConcept): LedgerEntry {
  const shown = Math.min((entry?.shown ?? 0) + 1, 32_767);
  const need = LEARNED_AFTER_SHOWS[concept];
  return { shown, done: (entry?.done ?? false) || (need !== undefined && shown >= need) };
}

/** Concepts `seat` learned by acting in this action (texts-v1 §3 «Засвоєно»). */
export function learnedBy(
  input: Pick<HintInput, 'seat' | 'before' | 'after' | 'events'>,
): LedgerConcept[] {
  const { seat, before, after, events } = input;
  const out = new Set<LedgerConcept>();
  for (const e of events) {
    switch (e.type) {
      case 'PROPERTY_BOUGHT':
        if (e.payload.seat === seat) out.add('L01');
        break;
      case 'BID_PLACED':
        if (e.payload.seat === seat) out.add('L02');
        break;
      case 'TRADE_ACCEPTED':
        // Spec §25 З361 (D621): the first deal also learns «Збери групу», which comes back until then.
        if (e.payload.from === seat || e.payload.to === seat) {
          out.add('L05');
          out.add('L04');
        }
        break;
      case 'UPGRADE_BUILT':
        if (e.payload.seat === seat) {
          out.add('L06');
          if (before.seats[seat]?.fairDiscountThisTurn === true) out.add('L11');
        }
        break;
      case 'MORTGAGED':
        if (e.payload.seat === seat) out.add('L08');
        break;
      case 'DEBT_SETTLED':
        if (e.payload.debtor === seat) out.add('L09');
        break;
      case 'RELEASED':
        if (e.payload.seat === seat) out.add('L10');
        break;
      default:
        break;
    }
  }
  if (groupIds(after).some((g) => ownsGroup(after, g, seat))) out.add('L04');
  return [...out];
}

// ---- on-card concepts (D61) ----

function onCardHints({ seat, before, after, events }: HintInput): HintMessage[] {
  const out: HintMessage[] = [];
  const t = after.turn;
  const b = before.turn;
  const buyCard =
    t !== null &&
    t.seat === seat &&
    t.phase === 'awaitBuy' &&
    !(b !== null && b.turnId === t.turnId && b.phase === 'awaitBuy');
  if (buyCard) out.push({ type: 'hint', concept: 'L01', params: {} });
  for (const e of events) {
    if (e.type === 'AUCTION_OPENED') {
      const au = after.interrupts.find((x) => x.kind === 'auction' && x.cell === e.payload.cell);
      if (au?.kind === 'auction' && au.eligible.includes(seat))
        out.push({ type: 'hint', concept: 'L02', params: {} });
    }
    if (e.type === 'DEBT_OPENED' && e.payload.debtor === seat)
      out.push({ type: 'hint', concept: 'L09', params: {} });
  }
  return dedupe(out);
}

/** No line hint while an auction is open or the seat is in its own debt or liquidation (D61). */
function lineBlocked(s: MatchState, seat: SeatId): boolean {
  return s.interrupts.some((x) => x.kind === 'auction' || x.debtor === seat);
}

// ---- line concepts ----

function lineHints(input: HintInput): HintMessage[] {
  const { seat, before, after, events } = input;
  const out: HintMessage[] = [];
  const add = (h: HintMessage | null): void => {
    if (h !== null) out.push(h);
  };
  for (const e of events) {
    switch (e.type) {
      case 'MONEY':
        if (e.payload.cause === 'rent' && e.payload.from === seat)
          add({ type: 'hint', concept: 'L03', params: { side: 'payer' } });
        if (e.payload.cause === 'rent' && e.payload.to === seat)
          add({ type: 'hint', concept: 'L03', params: { side: 'receiver' } });
        break;
      case 'TRADE_OFFERED':
      case 'TRADE_COUNTERED':
        if (e.payload.to === seat) add({ type: 'hint', concept: 'L05', params: {} });
        break;
      case 'UPGRADE_BUILT':
        if (e.payload.seat === seat && e.payload.level < 3)
          add({
            type: 'hint',
            concept: 'L07',
            params: { n: Math.min(99, Math.max(1, live(after))) },
          });
        break;
      case 'JAILED':
        if (e.payload.seat === seat) add({ type: 'hint', concept: 'L10', params: {} });
        break;
      case 'MOVED':
        if (e.payload.seat === seat && after.config.board[e.payload.to]?.kind === 'fair')
          add(fairHint(after, seat));
        break;
      case 'PROPERTY_BOUGHT':
        if (e.payload.seat === seat && isInfra(after, e.payload.cell))
          add({ type: 'hint', concept: 'L12', params: {} });
        break;
      case 'AUCTION_CLOSED':
        if (e.payload.winner === seat && isInfra(after, e.payload.cell))
          add({ type: 'hint', concept: 'L12', params: {} });
        break;
      case 'GLOBAL_DRAWN':
        add({ type: 'hint', concept: 'L13', params: {} });
        break;
      case 'LAST_ROUND':
        add({ type: 'hint', concept: 'L15', params: {} });
        break;
      default:
        break;
    }
  }
  add(groupHints(input));
  add(
    newGroupHint(before, after, seat) ??
      (events.some((e) => e.type === 'TURN_STARTED' && e.payload.seat === seat)
        ? heldGroupHint(after, seat)
        : null),
  );
  add(mortgageHint(before, after, seat, input.signals?.levelShort === true));
  add(roleHint(input));
  if (input.signals?.zapasStarted === true) add({ type: 'hint', concept: 'L16', params: {} });
  if (input.signals?.tradeOpened === true) add({ type: 'hint', concept: 'L05', params: {} });
  return dedupe(out);
}

/** L04: the seat now holds two of a group whose third belongs to another active seat. */
function groupHints({ seat, before, after, offer }: HintInput): HintMessage | null {
  // Trades are closed in the last round (TRADE_LAST_ROUND): «Збери групу» has nothing to offer then.
  if (after.lastRound) return null;
  for (const g of groupIds(after)) {
    const now = twoOfThree(after, g, seat);
    if (now === null || twoOfThree(before, g, seat)?.target === now.target) continue;
    return { type: 'hint', concept: 'L04', params: { button: offer(now.target, now.cell) } };
  }
  return null;
}

/** L04 again (З361): at the start of the seat's own turn, for a group it holds two of. */
function heldTwoHint({ seat, after, events, offer }: HintInput): HintMessage | null {
  if (after.lastRound) return null;
  if (!events.some((e) => e.type === 'TURN_STARTED' && e.payload.seat === seat)) return null;
  // Not while its own offer waits for an answer.
  if (Object.values(after.trades).some((o) => o.from === seat)) return null;
  for (const g of groupIds(after)) {
    const now = twoOfThree(after, g, seat);
    if (now !== null)
      return { type: 'hint', concept: 'L04', params: { button: offer(now.target, now.cell) } };
  }
  return null;
}

function twoOfThree(
  s: MatchState,
  g: GroupId,
  seat: SeatId,
): { target: SeatId; cell: CellIndex } | null {
  const cells = groupCells(s, g);
  const mine = cells.filter((c) => s.cells[c]?.owner === seat).length;
  const other = cells.find((c) => {
    const o = s.cells[c]?.owner;
    return o !== null && o !== undefined && o !== seat;
  });
  if (mine !== 2 || other === undefined) return null;
  const target = s.cells[other]?.owner;
  if (target === null || target === undefined || s.seats[target]?.status !== 'active') return null;
  return { target, cell: other };
}

/** L06: the seat completed a group in this action. */
function newGroupHint(before: MatchState, after: MatchState, seat: SeatId): HintMessage | null {
  for (const g of groupIds(after)) {
    if (!ownsGroup(after, g, seat) || ownsGroup(before, g, seat)) continue;
    const cell = cheapestBuildable(after, seat, [g]);
    return { type: 'hint', concept: 'L06', params: { button: cell === null ? null : { cell } } };
  }
  return null;
}

/**
 * L06 not yet shown although the seat holds a full group it can build on (clarity audit r2 H3): the group was
 * completed during an auction or a debt, or the hint was blocked then. Due when the seat's turn starts, not in the last
 * round (building no longer pays, D68).
 */
function heldGroupHint(s: MatchState, seat: SeatId): HintMessage | null {
  if (s.lastRound) return null;
  const cell = cheapestBuildable(
    s,
    seat,
    groupIds(s).filter((g) => ownsGroup(s, g, seat)),
  );
  return cell === null ? null : { type: 'hint', concept: 'L06', params: { button: { cell } } };
}

/** L11: stopped on «Ярмарок» holding a full group. */
function fairHint(s: MatchState, seat: SeatId): HintMessage | null {
  const full = groupIds(s).filter((g) => ownsGroup(s, g, seat));
  if (full.length === 0) return null;
  const cell = cheapestBuildable(s, seat, full);
  return { type: 'hint', concept: 'L11', params: { button: cell === null ? null : { cell } } };
}

/**
 * L08: short of cash for the buy card or (as the room reports) for a level, outside a debt. The cheapest free object
 * (group cell, AGENTS.md) without levels; `amount` = 50% of its nominal, as texts-v1 words it.
 */
function mortgageHint(
  before: MatchState,
  after: MatchState,
  seat: SeatId,
  levelShort: boolean,
): HintMessage | null {
  if (after.interrupts.length > 0) return null;
  if (!levelShort) {
    const t = after.turn;
    if (t === null || t.seat !== seat || t.phase !== 'awaitBuy') return null;
    const b = before.turn;
    if (b !== null && b.turnId === t.turnId && b.phase === 'awaitBuy') return null;
    const p = after.seats[seat];
    if (p === undefined || p.cash >= nominal(after, p.position)) return null;
  }
  let best: CellIndex | null = null;
  for (const x of after.cells) {
    if (x.owner !== seat || x.mortgage !== null || x.level !== 0) continue;
    if (after.config.board[x.index]?.kind !== 'property') continue;
    if (best === null || nominal(after, x.index) < nominal(after, best)) best = x.index;
  }
  if (best === null) return null;
  const amount = floorBp(nominal(after, best), [after.config.mortgageBp]);
  return { type: 'hint', concept: 'L08', params: { cell: best, amount } };
}

// ---- L14: the seat's own role took effect ----

function roleHint(input: HintInput): HintMessage | null {
  const { seat, before, after, events } = input;
  const role = after.seats[seat]?.role ?? null;
  if (role === null) return null;
  const l14 = (params: Extract<HintMessage, { concept: 'L14' }>['params']): HintMessage => ({
    type: 'hint',
    concept: 'L14',
    params,
  });
  const paid = (cause: string, from: SeatId | null, to: SeatId | null): Money | null => {
    for (const e of events) {
      if (e.type !== 'MONEY' || e.payload.cause !== cause) continue;
      if (from !== null && e.payload.from !== from) continue;
      if (to !== null && e.payload.to !== to) continue;
      return e.payload.amount;
    }
    return null;
  };
  switch (role) {
    case 'builder': {
      const cells = events.flatMap((e) =>
        e.type === 'UPGRADE_BUILT' && e.payload.seat === seat ? [e.payload.cell] : [],
      );
      const price = paid('build', seat, null);
      if (cells.length === 0 || price === null) return null;
      const amount = basketPriceWithoutRole(before, seat, cells) - price;
      return amount > 0 ? l14({ role, amount }) : null;
    }
    case 'auctioneer': {
      const closed = events.find((e) => e.type === 'AUCTION_CLOSED' && e.payload.winner === seat);
      if (closed?.type !== 'AUCTION_CLOSED') return null;
      // The winner's own bid may close the auction (cap reached, or everyone else passed): its BID_PLACED is in
      // this action's events, not in `before`.
      let bid: Money | null = null;
      for (const e of events)
        if (
          e.type === 'BID_PLACED' &&
          e.payload.cell === closed.payload.cell &&
          e.payload.seat === seat
        )
          bid = e.payload.amount;
      if (bid === null) {
        const au = before.interrupts.find(
          (x) => x.kind === 'auction' && x.cell === closed.payload.cell,
        );
        bid = au?.kind === 'auction' && au.high?.seat === seat ? au.high.bid : null;
      }
      if (bid === null) return null;
      const amount = bid - closed.payload.amount;
      return amount > 0 ? l14({ role, amount }) : null;
    }
    case 'logist': {
      for (const e of events) {
        if (e.type !== 'MONEY' || e.payload.cause !== 'rent' || e.payload.to !== seat) continue;
        const payer = e.payload.from;
        const at = payer === null ? undefined : after.seats[payer]?.position;
        if (at === undefined || !isInfra(after, at)) continue;
        const amount = e.payload.amount - infraRentWithoutRole(after, seat);
        if (amount > 0) return l14({ role, amount });
      }
      return null;
    }
    case 'financier': {
      const got = paid('mortgage', null, seat);
      const m = events.find((e) => e.type === 'MORTGAGED' && e.payload.seat === seat);
      if (m?.type === 'MORTGAGED' && got !== null) {
        const amount = got - floorBp(nominal(after, m.payload.cell), [after.config.mortgageBp]);
        if (amount > 0) return l14({ role, amount, redeem: false });
      }
      const r = events.find((e) => e.type === 'REDEEMED' && e.payload.seat === seat);
      if (r?.type === 'REDEEMED' && before.cells[r.payload.cell]?.mortgage?.feePaid === false) {
        const amount = ceilBp(nominal(after, r.payload.cell), [after.config.redeemFeeBp]);
        if (amount > 0) return l14({ role, amount, redeem: true });
      }
      return null;
    }
    case 'traveler': {
      if (paid('passStart', null, seat) === null) return null;
      const amount = roleDef(after, 'traveler').passStartExtra;
      return amount > 0 ? l14({ role, amount }) : null;
    }
    case 'negotiator': {
      const offered = events.some((e) => e.type === 'TRADE_OFFERED' && e.payload.from === seat);
      return offered && input.signals?.offerAfterReject === true ? l14({ role }) : null;
    }
  }
}

/**
 * What the builder would have paid for these levels without the role (engine `upgradePrice` and `buildBasket`: cells
 * in index order, one discount per level, «Ярмарок» first, then the token; D100, D226, D256).
 */
function basketPriceWithoutRole(s: MatchState, seat: SeatId, cells: readonly CellIndex[]): Money {
  const p = s.seats[seat];
  let fair = p?.fairDiscountThisTurn === true;
  let token = p?.upgradeDiscountToken === 1;
  let total = 0;
  for (const c of [...cells].sort((a, b) => a - b)) {
    const useFair = fair;
    const useToken = !useFair && token;
    total += levelPriceWithoutRole(s, c, useFair, useToken);
    if (useToken) token = false;
    else if (useFair) fair = false;
  }
  return total;
}

function levelPriceWithoutRole(s: MatchState, c: CellIndex, fair: boolean, token: boolean): Money {
  const d = s.config.board[c];
  if (d?.kind !== 'property') return 0;
  const lp = s.config.groups[d.group].levelPrice;
  const bps: number[] = [];
  const mod = s.globalEvent?.mod;
  if (mod?.kind === 'upgradePriceMult') bps.push(mod.multBp);
  if (fair) bps.push(10_000 - s.config.fairUpgradeDiscountBp);
  if (token) bps.push(10_000 - tokenDiscountBp(s));
  return Math.max(ceilBp(lp, [s.config.upgradePriceFloorBp]), ceilBp(lp, bps));
}

/** Infrastructure rent of `owner` without the logist's bonus (G1 kept). */
function infraRentWithoutRole(s: MatchState, owner: SeatId): Money {
  const n = s.config.board.filter(
    (d, i) => d.kind === 'infra' && s.cells[i]?.owner === owner,
  ).length;
  const base = s.config.infra.rentByCount[n - 1] ?? 0;
  const mod = s.globalEvent?.mod;
  return ceilBp(base, mod?.kind === 'infraRentMult' ? [mod.multBp] : []);
}

function tokenDiscountBp(s: MatchState): number {
  for (const c of s.config.deck)
    if (c.effect.type === 'nextUpgradeDiscount') return c.effect.discountBp;
  return 0;
}

// ---- board helpers (read-only copies of the engine's, which it does not export) ----

function groupIds(s: MatchState): GroupId[] {
  return Object.keys(s.config.groups) as GroupId[];
}

function groupCells(s: MatchState, g: GroupId): CellIndex[] {
  const out: CellIndex[] = [];
  s.config.board.forEach((d, i) => {
    if (d.kind === 'property' && d.group === g) out.push(i);
  });
  return out;
}

function ownsGroup(s: MatchState, g: GroupId, seat: SeatId): boolean {
  const cells = groupCells(s, g);
  return cells.length > 0 && cells.every((c) => s.cells[c]?.owner === seat);
}

/** The cell where one more level is allowed now, cheapest level price first, then lowest level, then index. */
function cheapestBuildable(
  s: MatchState,
  seat: SeatId,
  groups: readonly GroupId[],
): CellIndex | null {
  let best: { cell: CellIndex; price: Money; level: number } | null = null;
  for (const g of groups) {
    const cells = groupCells(s, g);
    if (!ownsGroup(s, g, seat) || cells.some((c) => s.cells[c]?.mortgage !== null)) continue;
    const price = s.config.groups[g].levelPrice;
    for (const c of cells) {
      const x = s.cells[c];
      if (x === undefined || x.level >= 3) continue;
      if (x.builtAtGlobalTurn !== null && s.globalTurn - x.builtAtGlobalTurn < live(s)) continue;
      if (best === null || price < best.price || (price === best.price && x.level < best.level))
        best = { cell: c, price, level: x.level };
    }
  }
  return best?.cell ?? null;
}

function live(s: MatchState): number {
  return s.seats.filter((p) => p.status === 'active').length;
}

function isInfra(s: MatchState, c: CellIndex): boolean {
  return s.config.board[c]?.kind === 'infra';
}

function nominal(s: MatchState, c: CellIndex): Money {
  const d = s.config.board[c];
  if (d?.kind === 'property') return s.config.groups[d.group].price;
  if (d?.kind === 'infra') return s.config.infra.price;
  return 0;
}

function roleDef<R extends RoleId>(s: MatchState, id: R): Extract<RoleDef, { id: R }> {
  return s.config.roles[id] as Extract<RoleDef, { id: R }>;
}

/** ceil(x × Π(bp / 10 000)) in exact integers (D1); x and the factors are small enough for a safe integer. */
function ceilBp(x: number, bps: readonly number[]): number {
  const den = 10_000 ** bps.length;
  const num = bps.reduce((a, b) => a * b, x);
  return intCeil(num, den);
}

function floorBp(x: number, bps: readonly number[]): number {
  const den = 10_000 ** bps.length;
  const num = bps.reduce((a, b) => a * b, x);
  return (num - (num % den)) / den;
}

function intCeil(num: number, den: number): number {
  const q = (num - (num % den)) / den;
  return num % den === 0 ? q : q + 1;
}

function dedupe(hs: readonly HintMessage[]): HintMessage[] {
  const seen = new Set<LedgerConcept>();
  return hs.filter((h) => (seen.has(h.concept) ? false : (seen.add(h.concept), true)));
}
