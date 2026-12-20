/**
 * The number on each cell of the island (plan I-L2): a free cell's price, the rent of a cell someone else owns. The
 * viewer's own cells, mortgaged ones (no rent) and cells that cannot be owned have none. A spectator sees every rent.
 */
import { cellRent } from '../match/why.ts';
import type { Config, State } from './model.ts';

export interface CellNumber {
  readonly amount: number;
  readonly rent: boolean;
}

export function cellNumbers(
  state: State,
  config: Config,
  seat: number | null,
): (CellNumber | null)[] {
  return config.board.map((def, i) => {
    if (def.kind !== 'property' && def.kind !== 'infra') return null;
    const owner = state.cells[i]?.owner ?? null;
    if (owner === null) {
      return {
        amount: def.kind === 'infra' ? config.infra.price : config.groups[def.group].price,
        rent: false,
      };
    }
    if (owner === seat) return null;
    const rent = cellRent(state, config, i);
    return rent > 0 ? { amount: rent, rent: true } : null;
  });
}
