/** Test helpers: a started match and bot inputs built from it. */
import { createRulesetConfig, project, reduce } from '@rollisle/engine';
import type { Action, MatchState, ProjectedState, SeatId } from '@rollisle/engine';
import { isLegal, legalOptions } from './legal.ts';
import { defaultSettings } from './sim/match.ts';
import { seededRng } from './sim/rng.ts';
import type { BotInput, Decision, Table } from './types.ts';

export function apply(s: MatchState | null, a: Omit<Action, 'seq'>): MatchState {
  const r = reduce(s as MatchState, { ...a, seq: (s?.seq ?? 0) + 1 } as Action);
  if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
  return r.state;
}

/** A 2-seat match (40 min) after role resolve: seat 0 builder, seat 1 logist, seat 0 to move. */
export function started(players = 2): MatchState {
  const config = createRulesetConfig(40, players);
  let s = apply(null, {
    type: 'SYS_START',
    by: 'system',
    config,
    settings: defaultSettings(40),
    seatOrder: Array.from({ length: players }, (_, i) => `p${i}`),
    deckOrder: config.deck.map((c) => c.id),
    globalMiniOrder: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
  } as Omit<Action, 'seq'>);
  const roles = ['builder', 'logist', 'traveler', 'financier', 'negotiator'] as const;
  const offers: Record<number, readonly [string, string]> = {};
  for (let i = 0; i < players; i++) offers[i] = [roles[i] as string, 'auctioneer'];
  s = apply(s, { type: 'SYS_ROLE_OFFERS', by: 'system', offers } as Omit<Action, 'seq'>);
  return apply(s, {
    type: 'SYS_ROLE_RESOLVE',
    by: 'system',
    randomPicks: Object.fromEntries(Object.entries(offers).map(([k, v]) => [k, v[0]])),
    freeOrder: ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler'],
  } as Omit<Action, 'seq'>);
}

export function roll(s: MatchState, by: SeatId, d1: number, d2: number): MatchState {
  return apply(s, {
    type: 'ROLL',
    by,
    dice: [d1, d2],
    spare: { dice: [1, 1, 1], deckOrder: s.config.deck.map((c) => c.id) },
  } as Omit<Action, 'seq'>);
}

export function inputFor(
  s: MatchState,
  seat: SeatId,
  decision: Decision,
  edit: (v: ProjectedState) => ProjectedState = (v) => v,
  table: Table = { humans: [], newcomers: [] },
): BotInput {
  return {
    view: edit(project(s, { kind: 'seat', seat })),
    config: s.config,
    seat,
    decision,
    legal: legalOptions(s, seat, decision),
    isLegal: (i) => isLegal(s, seat, i),
    table,
    rng: seededRng(1),
  };
}

export function withCash(v: ProjectedState, seat: SeatId, cash: number): ProjectedState {
  return { ...v, seats: v.seats.map((p) => (p.seat === seat ? { ...p, cash } : p)) };
}

/** The same state with `cells` owned by `seat` (test setup only; the engine accepts any well-formed state). */
export function own(s: MatchState, seat: SeatId, cells: readonly number[]): MatchState {
  return { ...s, cells: s.cells.map((x) => (cells.includes(x.index) ? { ...x, owner: seat } : x)) };
}
