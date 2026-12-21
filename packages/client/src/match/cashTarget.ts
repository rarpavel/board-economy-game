/**
 * Redesign G1: what the HUD's cash counter counts to. Money that leaves a seat shows at once (the payer's coins fly
 * off as it pays); money that arrives waits for its coins to land on the counter (`MoneyFeed`), so the number grows
 * as they arrive. The state and the landing can come in either order: a landing before the state is kept as credit.
 * If no coins land (a state alone, a rejoin), the caller settles after CASH_WAIT_MS. Pure, so it is unit-tested.
 */
export class CashTarget {
  /** What the counter shows (or counts to). */
  private shown: number;
  /** The cash in the newest state. */
  private cash: number;
  /** Landed coins the state has not brought yet. */
  private early = 0;

  constructor(cash: number) {
    this.shown = cash;
    this.cash = cash;
  }

  get target(): number {
    return this.shown;
  }

  /** True while the counter is behind the state or holds credit: the caller settles it after CASH_WAIT_MS. */
  get waiting(): boolean {
    return this.shown !== this.cash || this.early > 0;
  }

  /** A new state's cash; returns the change of the target (0 = nothing to show yet). */
  setCash(cash: number): number {
    this.cash = cash;
    if (cash <= this.shown) {
      this.early = 0;
      return this.moveTo(cash);
    }
    const take = Math.min(cash - this.shown, this.early);
    this.early -= take;
    return this.moveTo(this.shown + take);
  }

  /** Coins of `amount` landed on this counter; returns the change of the target. */
  landed(amount: number): number {
    const room = Math.max(0, this.cash - this.shown);
    const take = Math.min(room, amount);
    this.early += amount - take;
    return this.moveTo(this.shown + take);
  }

  /** The wait is over: the counter goes to the state's cash, credit is dropped. */
  settle(): number {
    this.early = 0;
    return this.moveTo(this.cash);
  }

  private moveTo(value: number): number {
    const delta = value - this.shown;
    this.shown = value;
    return delta;
  }
}
