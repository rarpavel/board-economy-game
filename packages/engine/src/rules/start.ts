/**
 * Match start and role selection (engine-draft v9 §2.4, §4.1; spec v9 §9; D44, D53, D104, D233, D259; К4).
 */
import type { Action } from '../types/actions.ts';
import type { RoleId, SeatId } from '../types/config.ts';
import type { MatchState } from '../types/state.ts';
import { emit, need, nominal, Rejection, seat, type Ctx, type DraftState } from './core.ts';
import { startNextTurn } from './turn.ts';

type Of<T extends Action['type']> = Extract<Action, { type: T }>;

/** SYS_START: seats in turn order, start cash with the per-seat step (D192, D200), start objects on 5 players (К4). */
export function startMatch(a: Of<'SYS_START'>): MatchState {
  const { config } = a;
  const seats = a.seatOrder.map((playerRef, i) => ({
    seat: i as SeatId,
    playerRef,
    role: null,
    cash: config.startCash + config.startCashStepPerSeat * i,
    position: 0,
    status: 'active' as const,
    jail: null,
    jailPasses: 0 as const,
    upgradeDiscountToken: 0 as const,
    fairDiscountThisTurn: false,
    turnsTaken: 0,
    skipTurns: 0,
    doublesInTurn: 0 as const,
    // D261: the room owns "Zapas" and writes it into snapshots.
    zapasLeftMs: 0,
  }));
  const cells = config.board.map((_, index) => ({
    index,
    owner: null as SeatId | null,
    level: 0 as const,
    mortgage: null,
    builtAtGlobalTurn: null,
  }));
  const state: MatchState = {
    seq: a.seq,
    config,
    settings: a.settings,
    status: 'rolePick',
    seats,
    cells,
    turn: null,
    interrupts: [],
    trades: {},
    globalEvent: null,
    round: 1,
    lastRound: false,
    lastRoundEnds: null,
    roundStart: false,
    emergency: false,
    pendingSurrenders: [],
    deck: { drawPile: [...a.deckOrder], discard: [] },
    globalMiniDeck: { drawPile: [...a.globalMiniOrder], discard: [] },
    globalsThisRound: [],
    cardChoice: null,
    rolePick: { offers: {}, picks: {} },
    result: null,
    globalTurn: 0,
    lastOfferId: 0,
    pairTrades: {},
    tradeMoves: {},
    eliminated: [],
  };
  // К4, D53: one start object per seat on 5 players, paid from the start cash.
  const draft = state as unknown as DraftState;
  for (const [k, c] of Object.entries(a.startObjects ?? {})) {
    const i = Number(k) as SeatId;
    const x = draft.cells[c];
    // К4: start objects are properties; anything else is a room error and the start is rejected.
    if (x === undefined || draft.config.board[c]?.kind !== 'property' || x.owner !== null) {
      throw new Rejection('NOT_OWNER');
    }
    x.owner = i;
    seat(draft, i).cash -= nominal(draft, c);
  }
  return state;
}

export function roleOffers(ctx: Ctx, a: Of<'SYS_ROLE_OFFERS'>): void {
  const { s } = ctx;
  need(s.status === 'rolePick' && s.rolePick !== null, 'WRONG_PHASE');
  const offers: typeof s.rolePick.offers = {};
  for (const [k, v] of Object.entries(a.offers)) {
    const seatId = Number(k) as SeatId;
    offers[seatId] = [...v];
    emit(s, { type: 'ROLE_OFFERED', payload: { seat: seatId, roles: [v[0], v[1]] } });
  }
  s.rolePick.offers = offers;
}

/** Simultaneous pick (D44): one of the seat's two offers, once. */
export function pickRole(ctx: Ctx, a: Of<'PICK_ROLE'>): void {
  const { s } = ctx;
  const rp = s.rolePick;
  need(s.status === 'rolePick' && rp !== null && Object.keys(rp.offers).length > 0, 'WRONG_PHASE');
  const offer = rp.offers[a.by];
  need(offer !== undefined && offer.includes(a.role), 'ROLE_NOT_OFFERED');
  need(rp.picks[a.by] === undefined || rp.picks[a.by] === null, 'WRONG_PHASE');
  rp.picks[a.by] = a.role;
  emit(s, { type: 'ROLE_PICKED', payload: { seat: a.by, role: a.role } });
}

/**
 * D104, D233, D259: seats from the last to the first take their pick if the role is still free, otherwise their
 * other offer, otherwise the first free role of `freeOrder`. A seat that did not pick takes `randomPicks[seat]`.
 * Р5-К4: without offers (solo "First game") the room's `randomPicks` are the roles.
 */
export function resolveRoles(ctx: Ctx, a: Of<'SYS_ROLE_RESOLVE'>): void {
  const { s } = ctx;
  const rp = s.rolePick;
  need(s.status === 'rolePick' && rp !== null, 'WRONG_PHASE');
  const withOffers = Object.keys(rp.offers).length > 0;
  const taken: RoleId[] = [];
  const firstFree = (): RoleId => {
    const r = a.freeOrder.find((x) => !taken.includes(x));
    need(r !== undefined, 'WRONG_PHASE');
    return r;
  };
  for (let i = s.seats.length - 1; i >= 0; i--) {
    const id = i as SeatId;
    let pick: RoleId;
    if (withOffers) {
      const o = rp.offers[id];
      need(o !== undefined, 'WRONG_PHASE');
      const [first, second] = o;
      need(first !== undefined && second !== undefined, 'WRONG_PHASE');
      pick = rp.picks[id] ?? a.randomPicks[id] ?? first;
      if (taken.includes(pick)) {
        const other = pick === first ? second : first;
        pick = taken.includes(other) ? firstFree() : other;
      }
    } else {
      pick = a.randomPicks[id] ?? firstFree();
      if (taken.includes(pick)) pick = firstFree();
    }
    taken.push(pick);
    seat(s, id).role = pick;
  }
  s.status = 'playing';
  s.rolePick = null;
  emit(s, { type: 'ROLES_RESOLVED', payload: { roles: s.seats.map((p) => p.role) } });
  startNextTurn(s, -1);
}
