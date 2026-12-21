/**
 * Redesign G1: the board tells the HUD when money moves as it plays (island plan I-M1), so a seat's cash ticks with its
 * coins, not when the server state arrives (the state runs ahead of the board by the dice, the hops and the flight).
 * A pulse only: the cash the counter ends on always comes from the server state.
 */
export type CashMoved = (delta: number) => void;
export type BoardBusy = (busy: boolean) => void;

/** Whether some part of the board plays, with listeners for its start and end. */
export interface BoardSignal {
  /** It started (true) or ended (false). */
  busy(busy: boolean): void;
  /** True while it plays. */
  readonly playing: boolean;
  /** Listens for it starting and ending; returns the unsubscribe. */
  onBusy(listener: BoardBusy): () => void;
}

export function createBoardSignal(): BoardSignal {
  const listeners = new Set<BoardBusy>();
  let playing = false;
  return {
    busy(busy) {
      if (busy === playing) return;
      playing = busy;
      for (const l of listeners) l(busy);
    },
    get playing() {
      return playing;
    },
    onBusy(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export interface MoneyFeed extends BoardSignal {
  /** Coins of `amount` reached `seat` (null = the bank, which has no counter). */
  landed(seat: number | null, amount: number): void;
  /** A payment of `amount` from `seat` started playing. */
  paid(seat: number, amount: number): void;
  /** Listens for money moving at `seat` (signed); returns the unsubscribe. */
  subscribe(seat: number, listener: CashMoved): () => void;
}

export function createMoneyFeed(): MoneyFeed {
  const listeners = new Map<number, Set<CashMoved>>();
  const board = createBoardSignal();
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
    busy: board.busy,
    get playing() {
      return board.playing;
    },
    onBusy: board.onBusy,
    subscribe(seat, listener) {
      const set = listeners.get(seat) ?? new Set<CashMoved>();
      set.add(listener);
      listeners.set(seat, set);
      return () => {
        set.delete(listener);
      };
    },
  };
}
