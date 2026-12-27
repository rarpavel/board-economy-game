/**
 * UI re-audit r6 personas M1 (spec §25 З241, D501): a buy or auction card says how much of the group the viewer holds
 * after buying, once the viewer already holds a cell of it («Поділля: після купівлі 3 з 3»). Null for infrastructure,
 * for a group the viewer holds nothing of, or without a seat.
 */
import type { Config, State } from '../board/model.ts';

export interface GroupAfter {
  readonly group: string;
  readonly n: number;
  readonly total: number;
}

export function groupAfter(
  state: State,
  config: Config,
  cell: number,
  seat: number | null,
): GroupAfter | null {
  // Hand-built states (tests) may carry no board or cells.
  const board = config.board as Config['board'] | undefined;
  const owned = state.cells as State['cells'] | undefined;
  if (seat === null || board === undefined || owned === undefined) return null;
  const def = board[cell];
  if (def?.kind !== 'property') return null;
  const cells = board.flatMap((d, i) =>
    d.kind === 'property' && d.group === def.group ? [i] : [],
  );
  const held = cells.filter((i) => i !== cell && owned[i]?.owner === seat).length;
  if (held === 0) return null;
  return { group: def.group, n: held + 1, total: cells.length };
}
