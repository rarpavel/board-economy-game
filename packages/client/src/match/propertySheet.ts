/**
 * Rows of the «Моє майно» sheet (UI redesign S5, artboard «Шторка „Моє майно“»): one row per holding with its group,
 * how much of the group the seat holds, its rent now and its price, group by group in board order, infrastructure
 * last. The same rows show another player's holdings, read-only.
 */
import type { Config, State } from '../board/model.ts';
import { groupCells, type GroupId } from './manage.ts';
import { cellRent } from './why.ts';

type Seat = State['seats'][number]['seat'];

export interface SheetRow {
  readonly cell: number;
  /** Group id, or null for infrastructure. */
  readonly group: GroupId | null;
  /** Cells of the group (or infrastructure) the seat holds, and how many there are. */
  readonly have: number;
  readonly total: number;
  /** Rent a visitor pays now (0 when mortgaged). */
  readonly rent: number;
  /** Nominal price of the cell. */
  readonly price: number;
  readonly level: number;
  readonly mortgaged: boolean;
}

export interface SheetSummary {
  readonly count: number;
  /** Sum of the holdings' prices. */
  readonly value: number;
}

function infraCells(config: Config): number[] {
  return config.board.flatMap((d, i) => (d.kind === 'infra' ? [i] : []));
}

export function sheetRows(state: State, config: Config, seat: Seat): SheetRow[] {
  const infra = infraCells(config);
  const owns = (c: number): boolean => state.cells[c]?.owner === seat;
  const rows: SheetRow[] = [];
  for (const group of Object.keys(config.groups) as GroupId[]) {
    const cells = groupCells(config, group);
    const have = cells.filter(owns).length;
    for (const c of cells.filter(owns)) {
      const x = state.cells[c];
      rows.push({
        cell: c,
        group,
        have,
        total: cells.length,
        rent: cellRent(state, config, c),
        price: config.groups[group]?.price ?? 0,
        level: x?.level ?? 0,
        mortgaged: x?.mortgage != null,
      });
    }
  }
  const haveInfra = infra.filter(owns).length;
  for (const c of infra.filter(owns)) {
    rows.push({
      cell: c,
      group: null,
      have: haveInfra,
      total: infra.length,
      rent: cellRent(state, config, c),
      price: config.infra.price,
      level: 0,
      mortgaged: state.cells[c]?.mortgage != null,
    });
  }
  return rows;
}

export function sheetSummary(rows: readonly SheetRow[]): SheetSummary {
  return { count: rows.length, value: rows.reduce((v, r) => v + r.price, 0) };
}

/** Colour of the row's stripe: the group's token suffix, or `infra`. */
export function rowTone(row: SheetRow): string {
  return row.group === null ? 'infra' : row.group.toLowerCase();
}
