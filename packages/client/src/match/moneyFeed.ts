/**
 * Redesign G1: the board tells the HUD when money moves as it plays (island plan I-M1), so a seat's cash ticks with its
 * coins, not when the server state arrives (the state runs ahead of the board by the dice, the hops and the flight).
 * A pulse only: the cash the counter ends on always comes from the server state.
 */
export type CashMoved = (delta: number) => void;
export type BoardBusy = (busy: boolean) => void;

export interface MoneyFeed {
  /** Coins of `amount` reached `seat` (null = the bank, which has no counter). */
  landed(seat: number | null, amount: number): void;
  /** A payment of `amount` from `seat` started playing. */
  paid(seat: number, amount: number): void;
  /** The board started (true) or ended (false) playing. */
  busy(busy: boolean): void;
  /** True while the board plays. */
  readonly playing: boolean;
  /** Listens for money moving at `seat` (signed); returns the unsubscribe. */
  subscribe(seat: number, listener: CashMoved): () => void;
  /** Listens for the board starting and ending; returns the unsubscribe. */
  onBusy(listener: BoardBusy): () => void;
}

export function createMoneyFeed(): MoneyFeed {
  const listeners = new Map<number, Set<CashMoved>>();
  const busyListeners = new Set<BoardBusy>();
  let playing = false;
  const move = (seat: number, delta: number): void => {
    for (const l of listeners.get(seat) ?? []) l(delta);
  };
  return {
    landed(seat, amount) {
      if (seat !== null && amount > 0) move(seat, amount);
    },
    paid(seat, amount) {
      if (amount > 0) move(seat, -amount);
    },
    busy(busy) {
      if (busy === playing) return;
      playing = busy;
      for (const l of busyListeners) l(busy);
    },
    get playing() {
      return playing;
    },
    subscribe(seat, listener) {
      const set = listeners.get(seat) ?? new Set<CashMoved>();
      set.add(listener);
      listeners.set(seat, set);
      return () => {
        set.delete(listener);
      };
    },
    onBusy(listener) {
      busyListeners.add(listener);
      return () => {
        busyListeners.delete(listener);
      };
    },
  };
}
