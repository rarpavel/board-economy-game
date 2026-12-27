/**
 * Clarity audit r4 M5 (spec §25 З234, D494): what the creditor of a bankruptcy reads. `owed` is the debt as the open
 * debt card showed it (undefined when this viewer never saw it), `got` what the bankruptcy paid this viewer, and
 * `liquidating` whether the bankrupt's property is still to be auctioned (the creditor takes up to what is owed).
 */
export type BankruptLine =
  'ui.log.bankrupt' | 'ui.debt.bankruptToYou' | 'ui.debt.bankruptToYouLost';

export function bankruptLine(
  owed: number | undefined,
  got: number,
  liquidating: boolean,
): BankruptLine {
  if (owed === undefined || got >= owed) return 'ui.log.bankrupt';
  return liquidating ? 'ui.debt.bankruptToYou' : 'ui.debt.bankruptToYouLost';
}
