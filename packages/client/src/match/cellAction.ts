/**
 * UI redesign S5: the cell card's own actions on a holding (mortgage, redeem, a level sale). The card and «Моє майно»
 * live apart (card slot, match sheet); the panel that owns the guards and the pending action takes the request, as
 * hint buttons reach it through `hintAction.ts`.
 */
export interface CellAction {
  readonly kind: 'mortgage' | 'redeem' | 'sell';
  readonly cell: number;
}

type Listener = (action: CellAction) => void;
const listeners = new Set<Listener>();

export function requestCellAction(action: CellAction): void {
  for (const l of listeners) l(action);
}

export function onCellAction(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
