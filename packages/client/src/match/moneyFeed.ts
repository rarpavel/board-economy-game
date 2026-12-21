/**
 * Redesign G1: the board tells the HUD when coins paid to a seat have landed on its cash (island plan I-M1,
 * `onCoinsLanded`), so the counter counts up as the coins arrive, not when the state does. A pulse only: the cash
 * shown always comes from the server state.
 */
export type CoinsLanded = (amount: number) => void;

export interface MoneyFeed {
  /** Coins of `amount` reached `seat` (null = the bank, which has no counter). */
  landed(seat: number | null, amount: number): void;
  /** Listens for landings on `seat`; returns the unsubscribe. */
  subscribe(seat: number, listener: CoinsLanded): () => void;
}

export function createMoneyFeed(): MoneyFeed {
  const listeners = new Map<number, Set<CoinsLanded>>();
  return {
    landed(seat, amount) {
      if (seat === null || amount <= 0) return;
      for (const l of listeners.get(seat) ?? []) l(amount);
    },
    subscribe(seat, listener) {
      const set = listeners.get(seat) ?? new Set<CoinsLanded>();
      set.add(listener);
      listeners.set(seat, set);
      return () => {
        set.delete(listener);
      };
    },
  };
}
