/**
 * Spec 129 decision 7 (D208): web checkouts open right now, for the waiting room's start hold. In-process: one game
 * machine (D189) runs both the purchase route and the rooms. The purchase route reports a new checkout, the webhook
 * its end; a room asks who of its members pays and listens for changes. A restart forgets them, which only lets a
 * held start go ahead.
 */

/** D208: a start waits at most this long from the checkout's creation. */
export const CHECKOUT_HOLD_MS = 2 * 60_000;
/** Open checkouts older than this are forgotten (the provider's own session has long expired). */
const FORGET_MS = 60 * 60_000;

interface Open {
  readonly userId: string;
  readonly at: number;
}

export class CheckoutRegistry {
  private readonly open = new Map<string, Open>();
  private readonly listeners = new Set<(userId: string) => void>();

  opened(checkoutId: string, userId: string, at: number): void {
    this.forgetOld(at);
    this.open.set(checkoutId, { userId, at });
    this.emit(userId);
  }

  closed(checkoutId: string): void {
    const o = this.open.get(checkoutId);
    if (o === undefined) return;
    this.open.delete(checkoutId);
    this.emit(o.userId);
  }

  /** The user's open checkout younger than the hold that ends last, with that end; null = not holding. */
  holding(userId: string, now: number): { checkoutId: string; until: number } | null {
    let best: { checkoutId: string; until: number } | null = null;
    for (const [checkoutId, o] of this.open) {
      const until = o.at + CHECKOUT_HOLD_MS;
      if (o.userId === userId && until > now && (best === null || until > best.until))
        best = { checkoutId, until };
    }
    return best;
  }

  /** Until when the user holds a start; null = not holding. */
  holdsUntil(userId: string, now: number): number | null {
    return this.holding(userId, now)?.until ?? null;
  }

  isOpenId(checkoutId: string): boolean {
    return this.open.has(checkoutId);
  }

  /** The user has a checkout still open, of any age (still paying when the hold ran out). */
  isOpen(userId: string): boolean {
    for (const o of this.open.values()) if (o.userId === userId) return true;
    return false;
  }

  /** Calls `fn` with the user whose checkouts changed; returns the unsubscribe. */
  subscribe(fn: (userId: string) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(userId: string): void {
    for (const fn of this.listeners) {
      try {
        fn(userId);
      } catch (e) {
        console.error('checkout listener failed', (e as Error).message);
      }
    }
  }

  private forgetOld(now: number): void {
    for (const [id, o] of this.open) if (now - o.at > FORGET_MS) this.open.delete(id);
  }
}

/** The process's registry, shared by the shop routes and the match rooms. */
export const CHECKOUTS = new CheckoutRegistry();
