/**
 * Redesign G1: what the HUD's cash counter counts to. While the board plays, the counter follows the money the board
 * moves (`MoneyFeed`: a payer's coins leave, a payee's land), so it stays at the board's moment, not the state's; what
 * no coins carry (a purchase, a building) shows when the board ends playing (`settle`). Each movement shows as its own
 * change, so a payment out and one in show apart. Pure, so it is unit-tested.
 */
export class CashTarget {
  /** What the counter shows (or counts to). */
  private shown: number;
  /** The cash in the newest state. */
  private cash: number;

  constructor(cash: number) {
    this.shown = cash;
    this.cash = cash;
  }

  get target(): number {
    return this.shown;
  }

  /** True while the counter is behind the state: the caller settles it when the board ends playing. */
  get waiting(): boolean {
    return this.shown !== this.cash;
  }

  /** A new state's cash; the counter waits for the board (returns nothing to show). */
  setCash(cash: number): void {
    this.cash = cash;
  }

  /** The board moved `delta` at this seat; returns the change of the target. */
  moved(delta: number): number {
    this.shown += delta;
    return delta;
  }

  /** The board shows the state: the counter goes to the state's cash; returns the change. */
  settle(): number {
    const delta = this.cash - this.shown;
    this.shown = this.cash;
    return delta;
  }
}
