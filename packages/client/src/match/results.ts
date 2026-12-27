/**
 * Match end for the grey client (ux-spec-v2 §6.10, #56): capital by its parts (glossary 18: cash, holdings at value,
 * 50% of levels, the pass card) and the gap to the leader. Same sums as the engine's `capital`, which decides places.
 */
import type { Config, State } from '../board/model.ts';
import { groupCells, groupOf, upgradeSaleValue } from './manage.ts';
import { cellValue } from './trade.ts';

type Seat = State['seats'][number]['seat'];

export interface Capital {
  readonly cash: number;
  /** Holdings at value: nominal, mortgaged ones minus their redemption. */
  readonly holdings: number;
  /** Levels at their sale value. */
  readonly levels: number;
  readonly pass: number;
  readonly total: number;
}

export function capitalOf(state: State, config: Config, seat: Seat): Capital {
  const p = state.seats.find((s) => s.seat === seat);
  const cash = p?.cash ?? 0;
  const pass = (p?.jailPasses ?? 0) * config.jailFine;
  let holdings = 0;
  let levels = 0;
  for (const x of state.cells) {
    if (x.owner !== seat) continue;
    holdings += cellValue(state, config, x.index);
    const g = groupOf(config, x.index);
    if (g !== null) levels += x.level * upgradeSaleValue(config, g);
  }
  return { cash, holdings, levels, pass, total: cash + holdings + levels + pass };
}

export interface ResultRow {
  readonly place: number;
  readonly seat: Seat;
  readonly capital: Capital;
  /** Behind the leader; 0 for the leader. */
  readonly gap: number;
  readonly out: boolean;
}

/**
 * Rows in the server's ranking order (the engine ranks; the client only explains). D158, scenario audit r2 group 2
 * M-3: seats left with «Вийти» (`left`) go last, as the meta step places them.
 */
export function resultRows(
  state: State,
  config: Config,
  left: ReadonlySet<number> = new Set(),
): ResultRow[] {
  const engine = state.result?.ranking ?? [];
  const ranking = [...engine.filter((x) => !left.has(x)), ...engine.filter((x) => left.has(x))];
  const lead = ranking[0] === undefined ? 0 : capitalOf(state, config, ranking[0]).total;
  return ranking.map((seat, i) => {
    const capital = capitalOf(state, config, seat);
    const status = state.seats.find((s) => s.seat === seat)?.status;
    return {
      place: i + 1,
      seat,
      capital,
      gap: Math.max(0, lead - capital.total),
      out: status !== 'active' || left.has(seat),
    };
  });
}

/** «m:ss» of the match clock. */
export function clockText(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Retention audit M5: one tip for a player who did not win, from the plain facts of their own capital: no property
 * at all, property without a single level, else the trade tip. Null for the winner, and for a seat that went out
 * (bankrupt or surrendered): its cells are gone by the end, so «no property» would be a wrong reading.
 */
export type LossTip = 'buy' | 'group' | 'build' | 'trade';
export function lossTip(
  row: Pick<ResultRow, 'place' | 'capital' | 'out'> | undefined,
  /** Retention audit r3 L1 (spec §25 З442): the seat ends with a whole group, so «collect a group» is old news. */
  ownsGroup = false,
): LossTip | null {
  if (row === undefined || row.place === 1 || row.out) return null;
  if (row.capital.holdings === 0) return 'buy';
  if (row.capital.levels === 0) return ownsGroup ? 'build' : 'group';
  return 'trade';
}

/** Whether `seat` owns every cell of at least one group in `state`, none of them mortgaged (so it can build there). */
export function ownsWholeGroup(state: State, config: Config, seat: Seat): boolean {
  const groups = Object.keys(config.groups) as (keyof Config['groups'])[];
  return groups.some((g) => {
    const cells = groupCells(config, g);
    return (
      cells.length > 0 &&
      cells.every((c) => state.cells[c]?.owner === seat && state.cells[c]?.mortgage == null)
    );
  });
}
