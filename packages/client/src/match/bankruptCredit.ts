/**
 * Clarity audit r4 M5 (spec §25 З234, D494): what the creditor of a bankruptcy reads. `owed` is the debt as
 * `DEBT_OPENED` told it to this viewer (undefined when it was owed to someone else), `got` what the bankruptcy paid
 * this viewer, and `liquidating` whether the bankrupt's property is still to be auctioned (the creditor takes up to
 * what is owed). Two short toasts: the sum, then where the rest may come from.
 */
export interface BankruptLine {
  readonly text: 'ui.log.bankrupt' | 'ui.debt.bankruptToYou';
  readonly rest: 'ui.debt.restAuctions' | 'ui.debt.restLost' | null;
}

export function bankruptLine(
  owed: number | undefined,
  got: number,
  liquidating: boolean,
): BankruptLine {
  if (owed === undefined || got >= owed) return { text: 'ui.log.bankrupt', rest: null };
  return {
    text: 'ui.debt.bankruptToYou',
    rest: liquidating ? 'ui.debt.restAuctions' : 'ui.debt.restLost',
  };
}
