/**
 * Buttons of the ledger hints (#96 decision 4): a hint asks a panel to open filled. The hint card and the panels
 * live apart (card queue, match sheet), so the request goes through this one-slot store.
 */
export type HintAction =
  /**
   * L04: a trade draft to `target` asking for `cell`, paying `cash` or giving `give`. Round-2 audit (u4 M5): the player
   * card opens an empty draft to its seat (`cell` null).
   */
  (
    | {
        readonly kind: 'trade';
        readonly target: number;
        readonly cell: number | null;
        readonly cash: number;
        readonly give: number | null;
      }
    /** L06, L11: the build basket with one level on `cell`. */
    | { readonly kind: 'build'; readonly cell: number }
    /** L08: «Моє майно» with `cell` highlighted; clarity audit r4 M6: null opens it without a mark. */
    | { readonly kind: 'property'; readonly cell: number | null }
  ) & {
    /**
     * UI redesign S5: the cell card asks a panel the same way (`card`); only a hint's own button (no `from`) counts as
     * a hint action in analytics.
     */
    readonly from?: 'card';
  };

type Listener = (action: HintAction) => void;
const listeners = new Set<Listener>();

export function requestHintAction(action: HintAction): void {
  for (const l of listeners) l(action);
}

export function onHintAction(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
